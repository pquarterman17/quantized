"""The cost cap counts what a request really makes the engine do: data sets, the second
domain in each, the spin matrix engine, the refl1d-style smearing, a broadening and the SLD
profiles of a result; and the new wire names reach the calc layer (``/evaluate``, ``/fit``)."""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.refl_quad_grid import estimate_nodes
from quantized.routes.reflectivity_cost import (
    FIT_MAX_EVAL_UNITS,
    MATRIX_WEIGHT,
    PROFILE_POINTS,
    curve_units,
    eval_units,
    profile_units,
)
from quantized.routes.reflectivity_models import ReflFitRequest

client = TestClient(app)


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


FILM = [_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
        _p("L1.roughness", 4.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]


def _chan(n: int = 100, **kw: Any) -> dict[str, Any]:
    q = np.linspace(0.01, 0.2, n)
    r = np.exp(-12 * q) + 1e-6
    return {"q": q.tolist(), "r": r.tolist(), "dr": (0.05 * r).tolist(), **kw}


def _req(params: list[dict[str, Any]], chans: list[dict[str, Any]]) -> ReflFitRequest:
    return ReflFitRequest.model_validate({"parameters": params, "channels": chans})


def test_the_profiles_of_a_result_are_counted() -> None:
    req = _req(FILM, [_chan()])
    assert profile_units(req) == PROFILE_POINTS * 3
    assert eval_units(req) == curve_units(req) + profile_units(req) == 100 * 3 + 400 * 3


def test_every_data_set_and_spin_is_one_more_profile() -> None:
    p = FILM + [_p("L1.msld", 1e-6), _p("S2.L1.sld", 3e-6)]
    one = profile_units(_req(p, [_chan(spin="+")]))
    both = profile_units(_req(p, [_chan(spin="+"), _chan(spin="-")]))
    sets = profile_units(_req(p, [_chan(spin="+"), _chan(spin="-"), _chan(stack="S2")]))
    assert both == 2 * one and sets == 3 * one


def test_a_second_domain_and_the_matrix_engine_are_counted() -> None:
    domain = FILM + [_p("L1.msld", 1e-6), _p("L1.mangle", 40.0, vary=True, min=0, max=90),
                     _p("B.L0.sld", 0.0, tie="L0.sld"), _p("B.L1.thickness", 200.0,
                                                           tie="L1.thickness"),
                     _p("B.L1.sld", 4e-6, tie="L1.sld"), _p("B.L1.roughness", 4.0,
                                                           tie="L1.roughness"),
                     _p("B.L1.msld", 1e-6, tie="L1.msld"), _p("B.L2.sld", 2.07e-6, tie="L2.sld"),
                     _p("B.L2.roughness", 3.0, tie="L2.roughness"),
                     _p("mix.fraction", 0.3)]
    chans = [_chan(spin="+"), _chan(spin="-")]
    with_b = curve_units(_req(domain, chans))
    plain = curve_units(_req([p for p in domain if not p["name"].startswith(("B.", "mix"))],
                             chans))
    assert plain == MATRIX_WEIGHT * 100 * 3  # one call gives both cross sections of the grid
    assert with_b == MATRIX_WEIGHT * 100 * (3 + 3)  # and the second stack's rows
    other = [_chan(spin="+"), {**_chan(80, spin="-")}]  # a different grid is a second call
    assert curve_units(_req(domain, other)) == MATRIX_WEIGHT * (100 + 80) * 6


def test_the_refl1d_smearing_and_a_broadening_are_counted() -> None:
    sharp = curve_units(_req(FILM, [_chan()]))
    assert sharp == 300
    near = curve_units(_req(FILM, [_chan(resolution=0.02)]))
    # a smeared curve costs what its shared grid evaluates (calc.refl_quad), no longer 21 per point
    q = np.linspace(0.01, 0.2, 100)
    assert near == estimate_nodes(q, 0.02 * q) * 3
    assert near > sharp
    lines = curve_units(_req(FILM, [_chan(resolution=0.02, smearing="data_points")]))
    assert lines == 300 + 100 * 100 // 4
    wide = FILM + [_p("sample_broadening", 0.02)]
    # a broadening alone gives no resolution to read: 3 % of Q stands in for it
    assert curve_units(_req(wide, [_chan(wavelength=4.75, angular_divergence=0.02)])) == (
        estimate_nodes(q, 0.03 * q) * 3)
    zero = FILM + [_p("sample_broadening", 0.0)]
    assert curve_units(_req(zero, [_chan(wavelength=4.75, angular_divergence=0.02)])) == sharp


def test_a_request_over_the_cap_through_sets_is_refused_before_it_runs() -> None:
    n = 4500  # narrow windows: the points do not share a grid, so each costs its own nodes
    p = FILM + [_p("S2.L1.sld", 3e-6), _p("S3.L1.sld", 3e-6)]
    ch = [_chan(n, resolution=2e-5, stack=st) for st in (None, "S2", "S3", "S3")]
    assert eval_units(_req(p, ch)) > FIT_MAX_EVAL_UNITS > eval_units(_req(p, ch[:3]))
    for route in ("evaluate", "fit", "fit/job"):
        r = client.post(f"/api/reflectivity/{route}", json={"parameters": p, "channels": ch})
        assert r.status_code == 422 and "point-layer evaluations" in r.json()["detail"], route


def test_the_wire_names_reach_the_model_and_the_result_has_per_data_set_values() -> None:
    n = 40
    q = np.linspace(0.01, 0.12, n)
    chans = [{"q": q.tolist(), "r": [1.0] * n, "dr": [1.0] * n, "wavelength": 4.75,
              "angular_divergence": 0.02, "dq": (0.03 * q).tolist(),
              "theta_offset": "off_1", "sample_broadening": "wid_1"},
             {"q": q.tolist(), "r": [1.0] * n, "dr": [1.0] * n, "stack": "S2", "dq":
              (0.03 * q).tolist(), "wavelength": 4.75, "angular_divergence": 0.02}]
    body = {"parameters": FILM + [_p("off_1", 0.05), _p("wid_1", 0.03), _p("S2.L1.sld", 3e-6)],
            "channels": chans}
    r = client.post("/api/reflectivity/evaluate", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert [s["set"] for s in out["sets"]] == ["S1", "S2"]
    assert sum(s["chi2"] for s in out["sets"]) == out["chi2"]
    assert all(s["reduced_chi2"] == s["chi2"] / s["n_points"] for s in out["sets"])
    plain = client.post("/api/reflectivity/evaluate", json={
        "parameters": FILM + [_p("S2.L1.sld", 3e-6)], "channels": [
            {k: v for k, v in c.items() if k not in ("theta_offset", "sample_broadening")}
            for c in chans]}).json()
    assert out["curves"][0]["model"] != plain["curves"][0]["model"]  # the offset moved it
    bare = {**chans[0]}
    bare.pop("wavelength")
    r = client.post("/api/reflectivity/evaluate", json={**body, "channels": [bare, chans[1]]})
    assert r.status_code == 422 and "needs the wavelength" in r.json()["detail"]
