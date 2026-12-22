"""``evaluate_reflectivity`` / POST /api/reflectivity/evaluate: the model at its given values.

The evidence is that a fit given the SAME values with every parameter fixed reports the same
curves, profiles and objective, one case of each kind of model; and that the plain case is
the physics /simulate uses.
"""

from __future__ import annotations

import copy
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from _refl_repeat_synth import block_model
from quantized.app import app
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from test_api_reflectivity_graded_fit import _body as graded_body
from test_api_reflectivity_sets import _two_samples
from test_refl_flip_domains import _data as domain_data
from test_refl_flip_domains import _domains
from test_refl_mixture import model as mixture_model

client = TestClient(app)
Q = np.linspace(0.01, 0.2, 60)


def P(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _film(**extra: float) -> list[dict[str, Any]]:
    cells = {"L0.sld": 0.0, "L1.thickness": 250.0, "L1.sld": 6e-6, "L1.roughness": 4.0,
             "L2.sld": 2.07e-6, "L2.roughness": 3.0, "scale": 1.0, "background": 1e-7, **extra}
    return [P(n, v) for n, v in cells.items()]


def _chan(q: np.ndarray = Q, spin: str | None = None, **kw: Any) -> dict[str, Any]:
    return {"q": q.tolist(), "r": (1e-3 * (1 + q) ** -4).tolist(), "dr": (2e-5 * (1 + q)).tolist(),
            "spin": spin, **kw}


def _case_plain() -> dict[str, Any]:
    return {"parameters": _film(), "channels": [_chan()]}


def _case_dq() -> dict[str, Any]:
    return {"parameters": _film(), "channels": [_chan(dq=(0.02 * Q).tolist())]}


def _case_two_spins() -> dict[str, Any]:
    return {"parameters": _film(**{"L1.msld": 1.5e-6}),
            "channels": [_chan(spin="+", resolution=0.02), _chan(spin="-", resolution=0.02)]}


def _case_four_spins() -> dict[str, Any]:
    return {"parameters": _film(**{"L1.msld": 1.5e-6, "L1.mangle": 40.0}),
            "channels": [_chan(spin=s, resolution=0.02) for s in ("+", "+-", "-+", "-")]}


def _case_mixture() -> dict[str, Any]:
    return {"parameters": mixture_model(0.3), "channels": [_chan()]}


def _case_domain() -> dict[str, Any]:
    ps = _domains(False, b=(70.0, False), share=(0.4, 0.0, 1.0))
    return {"parameters": ps, "channels": domain_data(ps, 1, n=40)}


def _case_graded() -> dict[str, Any]:
    body = graded_body()
    return {k: body[k] for k in ("parameters", "channels", "graded")}


def _case_repeats() -> dict[str, Any]:
    ps, rep = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)], 20, top=5.0)
    return {"parameters": ps, "channels": [_chan()], "repeats": rep}


def _case_two_samples() -> dict[str, Any]:
    body = _two_samples()
    return {"parameters": body["parameters"], "channels": body["channels"]}


def _case_tie_expr() -> dict[str, Any]:
    ps = _film() + [P("L3.thickness", 80.0), P("L3.sld", 3e-6), P("L3.roughness", 2.0),
                    P("L4.sld", 2.07e-6), P("L4.roughness", 3.0)]
    ps = [p for p in ps if p["name"] not in ("L2.sld", "L2.roughness")]
    ps += [P("L2.thickness", 50.0, expr="L3.thickness * 0.5"),
           P("L2.sld", 4e-6, tie="L3.sld"), P("L2.roughness", 3.0)]
    return {"parameters": ps, "channels": [_chan()]}


CASES = {
    "plain": _case_plain, "dq": _case_dq, "two spins": _case_two_spins,
    "four spins": _case_four_spins, "mixture": _case_mixture, "domain": _case_domain,
    "graded": _case_graded, "repeats": _case_repeats, "two samples": _case_two_samples,
    "tie and expression": _case_tie_expr,
}


def _fixed(body: dict[str, Any]) -> dict[str, Any]:
    out = copy.deepcopy(body)
    for p in out["parameters"]:
        p["vary"] = False
    return out


def _vary_everything(body: dict[str, Any]) -> dict[str, Any]:
    """What the workspace sends mid-edit: vary on, bounds that EXCLUDE the value."""
    out = copy.deepcopy(body)
    for p in out["parameters"]:
        if not p.get("tie") and not p.get("expr"):
            p.update(vary=True, min=p["value"] + 1.0, max=p["value"] + 2.0)
    return out


def _close(a: Any, b: Any, path: str = "") -> None:
    if isinstance(a, dict):
        assert a.keys() == b.keys(), path
        for k in a:
            _close(a[k], b[k], f"{path}.{k}")
    elif isinstance(a, list):
        assert len(a) == len(b), path
        if a and isinstance(a[0], (int, float, type(None))):
            x = np.array([np.nan if v is None else v for v in a], float)
            y = np.array([np.nan if v is None else v for v in b], float)
            np.testing.assert_allclose(x, y, rtol=1e-12, atol=0, equal_nan=True, err_msg=path)
        else:
            for i, (u, v) in enumerate(zip(a, b, strict=True)):
                _close(u, v, f"{path}[{i}]")
    elif isinstance(a, float):
        assert a == pytest.approx(b, rel=1e-12, abs=0), path
    else:
        assert a == b, path


@pytest.mark.parametrize("name", list(CASES))
def test_evaluate_equals_the_fit_at_the_same_fixed_values(name: str) -> None:
    body = CASES[name]()
    kw = {"graded": body.get("graded"), "repeats": body.get("repeats")}
    fit = fit_reflectivity(_fixed(body)["parameters"], body["channels"], **kw)
    # vary and bounds of the request are ignored: values out of their own bounds still evaluate
    ev = evaluate_reflectivity(_vary_everything(body)["parameters"], body["channels"], **kw)
    assert fit["n_free"] == 0 and ev["n_free"] == 0
    for key in ("curves", "sld_profiles", "chi2", "reduced_chi2", "n_points", "weighting"):
        _close(fit[key], ev[key], key)
    _close(fit.get("magnetic_profiles"), ev.get("magnetic_profiles"), "magnetic_profiles")
    assert ev["chi2"] > 0 and "verdict" not in ev and "parameters" not in ev


def test_the_cases_cover_what_a_fit_reports() -> None:
    assert evaluate_reflectivity(**{**_case_four_spins(), "weighting": "dr"})["magnetic_profiles"]
    dom = evaluate_reflectivity(**_case_domain())
    assert [m["stack"][:7] for m in dom["magnetic_profiles"]] == ["stack 1", "stack 2"]
    two = evaluate_reflectivity(**_case_two_samples())
    assert {c["set"] for c in two["curves"]} == {"S1", "S2"}
    assert len(evaluate_reflectivity(**_case_four_spins())["curves"]) == 4


def test_the_log_weighting_reports_no_chi_square() -> None:
    body = _case_plain()
    fit = fit_reflectivity(_fixed(body)["parameters"], body["channels"], weighting="log")
    ev = evaluate_reflectivity(body["parameters"], body["channels"], weighting="log")
    assert ev["chi2"] is None and ev["reduced_chi2"] is None
    assert ev["sum_sq_log"] == pytest.approx(fit["sum_sq_log"], rel=1e-12)


def test_the_plain_case_is_the_physics_simulate_uses() -> None:
    body = _case_plain()
    ev = evaluate_reflectivity(body["parameters"], body["channels"])["curves"][0]
    layers = [[0, 0.0, 0.0, 0.0], [250.0, 6e-6, 0.0, 4.0], [0, 2.07e-6, 0.0, 3.0]]
    sim = client.post("/api/reflectivity/simulate", json={
        "layers": layers, "q_min": float(Q[0]), "q_max": float(Q[-1]), "n_points": len(Q),
        "scale": 1.0, "background": 1e-7, "resolution": None})
    assert sim.status_code == 200, sim.text
    out = sim.json()
    np.testing.assert_allclose(out["q"], ev["q"], rtol=1e-12)
    np.testing.assert_allclose(out["r"], ev["model"], rtol=1e-9)


def test_the_route_returns_the_same_as_the_calc_and_a_fit_body_is_accepted() -> None:
    body = {**_case_four_spins(), "max_nfev": 5, "starts": 3}
    r = client.post("/api/reflectivity/evaluate", json=_vary_everything(body))
    assert r.status_code == 200, r.text
    out = r.json()
    ref = evaluate_reflectivity(body["parameters"], body["channels"])
    _close(ref["curves"], out["curves"], "curves")
    assert out["reduced_chi2"] == pytest.approx(ref["reduced_chi2"], rel=1e-12)
    assert out["magnetic_profiles"] and "verdict" not in out


@pytest.mark.parametrize(("edit", "needle"), [
    (lambda b: b.update(weighting="dr", channels=[{**_chan(), "dr": None}]), "dR"),
    (lambda b: b["parameters"].append(P("scale", 1.0, expr="nothing + 1")), "unique"),
    (lambda b: b["parameters"].__setitem__(-1, P("background", 1.0, tie="L9.sld")), "L9.sld"),
])
def test_a_model_a_fit_would_refuse_is_refused_the_same_way(edit: Any, needle: str) -> None:
    body = _case_plain()
    edit(body)
    fit = client.post("/api/reflectivity/fit", json=body)
    ev = client.post("/api/reflectivity/evaluate", json=body)
    assert fit.status_code == ev.status_code == 422, (fit.text, ev.text)
    assert fit.json()["detail"] == ev.json()["detail"]
    assert needle in ev.text


def test_the_cost_cap_applies() -> None:
    body = _case_repeats()
    body["repeats"][0]["count"] = 500
    q = np.linspace(0.01, 0.2, 400)
    body["channels"] = [_chan(q, dq=(0.02 * q).tolist())]
    assert client.post("/api/reflectivity/evaluate", json=body).status_code == 422
