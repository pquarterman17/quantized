"""Several samples in one reflectivity fit (calc.refl_sets), derived parameters on the
fit path, and the guarantee that an old single-sample payload gives the same answer.

Truth data come from an independent Parratt written in tests/_refl_sets_synth.py, never
from the function under test."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_sets_synth import Q, parratt, sample_rows
from quantized.calc.refl_fit import fit_reflectivity
from quantized.routes._payload import to_jsonable

FIX = Path(__file__).parent / "fixtures"


def _chan(rows: list[list[float]], stack: str | None, spin: int = 0,
          msld: list[float] | None = None, label: str = "") -> dict[str, Any]:
    r = parratt(Q, rows, spin, msld)
    return {"q": Q.tolist(), "r": r.tolist(), "dr": (0.03 * r).tolist(), "stack": stack,
            "spin": {0: None, 1: "+", -1: "-"}[spin], "label": label or (stack or "S1")}


def _base(**over: dict[str, Any]) -> list[dict[str, Any]]:
    """Layer cells of the shared model; ``over`` maps a name to its spec changes."""
    cells = [
        ("L0.sld", 0.0), ("L1.thickness", 297.0), ("L1.sld", 9.4e-6), ("L1.roughness", 5.0),
        ("L2.thickness", 98.0), ("L2.sld", 4.5e-6), ("L2.roughness", 4.0),
        ("L3.sld", 2.07e-6), ("L3.roughness", 3.0), ("scale", 1.0), ("background", 0.0),
    ]
    return [{"name": n, "value": v, **over.get(n, {})} for n, v in cells]


NI_VARY = {"L1.thickness": {"vary": True, "min": 250.0, "max": 350.0}}


def test_two_samples_sharing_a_layer_recover_the_truth() -> None:
    chans = [_chan(sample_rows(100.0), None), _chan(sample_rows(180.0), "S2")]
    params = _base(**NI_VARY, **{"L2.thickness": {"vary": True, "min": 60.0, "max": 150.0}})
    params.append({"name": "S2.L2.thickness", "value": 177.0, "vary": True, "min": 120.0,
                   "max": 240.0})
    out = fit_reflectivity(params, chans)
    got = {p["name"]: p["value"] for p in out["parameters"]}
    assert got["L1.thickness"] == pytest.approx(300.0, abs=0.05)  # one Ni layer for both
    assert got["L2.thickness"] == pytest.approx(100.0, abs=0.05)
    assert got["S2.L2.thickness"] == pytest.approx(180.0, abs=0.05)
    assert [c["set"] for c in out["curves"]] == ["S1", "S2"]
    assert sorted({p["set"] for p in out["sld_profiles"]}) == ["S1", "S2"]
    assert out["n_free"] == 3
    assert sum(c["chi2"] for c in out["curves"]) == pytest.approx(out["chi2"], rel=1e-12)
    assert sum(c["n_points"] for c in out["curves"]) == out["n_points"]


def test_a_missing_cell_inherits_the_first_samples_value() -> None:
    # Only the primary's Ni thickness is fitted; S2 gives no Ni cell and a different cap.
    chans = [_chan(sample_rows(100.0), None), _chan(sample_rows(180.0), "S2")]
    params = _base(**NI_VARY, **{"L2.thickness": {"vary": True, "min": 60.0, "max": 150.0}})
    params.append({"name": "S2.L2.thickness", "value": 180.0})
    out = fit_reflectivity(params, chans)
    got = {p["name"]: p["value"] for p in out["parameters"]}
    assert got["L1.thickness"] == pytest.approx(300.0, abs=0.05)  # moved S2's Ni too
    for c, rows in zip(out["curves"], (sample_rows(100.0), sample_rows(180.0)), strict=True):
        assert np.max(np.abs(np.array(c["model"]) / parratt(np.array(c["q"]), rows) - 1)) < 1e-5


def test_the_curves_match_an_independent_parratt_for_each_sample() -> None:
    chans = [_chan(sample_rows(100.0), None), _chan(sample_rows(180.0), "S2")]
    params = _base(**{"L1.thickness": {"value": 300.0, "vary": True, "min": 250.0, "max": 350.0}})
    params.append({"name": "S2.L2.thickness", "value": 180.0})
    params = [{**p, "value": 100.0} if p["name"] == "L2.thickness" else p for p in params]
    out = fit_reflectivity(params, chans)
    for c, au in zip(out["curves"], (100.0, 180.0), strict=True):
        ref = parratt(np.array(c["q"]), sample_rows(au))
        assert np.max(np.abs(np.array(c["model"]) / ref - 1)) < 1e-9


def test_up_and_down_spins_across_two_samples() -> None:
    msld = [0.0, 1.5e-6, 0.0, 0.0]
    caps = {None: 100.0, "S2": 180.0}
    chans = [_chan(sample_rows(caps[s]), s, sp, msld, f"{s or 'S1'}{'+' if sp > 0 else '-'}")
             for s in (None, "S2") for sp in (1, -1)]
    params = _base(**{"L2.thickness": {"vary": True, "min": 60.0, "max": 150.0},
                      "L1.thickness": {"value": 300.0}}) + [
        {"name": "L1.msld", "value": 1.3e-6, "vary": True, "min": 0.0, "max": 3e-6},
        {"name": "S2.L2.thickness", "value": 177.0, "vary": True, "min": 120.0, "max": 240.0}]
    out = fit_reflectivity(params, chans)
    got = {p["name"]: p["value"] for p in out["parameters"]}
    assert got["L1.msld"] == pytest.approx(1.5e-6, rel=1e-3)  # one magnetisation for both
    assert got["L2.thickness"] == pytest.approx(100.0, abs=0.05)
    assert got["S2.L2.thickness"] == pytest.approx(180.0, abs=0.05)
    assert [(c["set"], c["spin"]) for c in out["curves"]] == [
        ("S1", "+"), ("S1", "-"), ("S2", "+"), ("S2", "-")]
    assert sorted((p["set"], p["spin"]) for p in out["sld_profiles"]) == [
        ("S1", "+"), ("S1", "-"), ("S2", "+"), ("S2", "-")]
    for c, (s, sp) in zip(out["curves"], [(None, 1), (None, -1), ("S2", 1), ("S2", -1)],
                          strict=True):
        ref = parratt(np.array(c["q"]), sample_rows(caps[s], 300.0), sp, msld)
        assert np.max(np.abs(np.array(c["model"]) / ref - 1)) < 1e-3


def test_a_sum_constraint_holds_exactly_in_the_result() -> None:
    truth = [[0, 0, 0, 0], [320.0, 9.4e-6, 0, 5.0], [180.0, 4.5e-6, 0, 4.0], [0, 2.07e-6, 0, 3.0]]
    chans = [{"q": Q.tolist(), "r": parratt(Q, truth).tolist(),
              "dr": (0.03 * parratt(Q, truth)).tolist()}]
    params = _base(**{"L1.thickness": {"value": 310.0, "vary": True, "min": 250.0, "max": 400.0},
                      "L2.thickness": {"value": 190.0, "expr": "500 - L1.thickness"}})
    out = fit_reflectivity(params, chans)
    by = {p["name"]: p for p in out["parameters"]}
    assert by["L1.thickness"]["value"] == pytest.approx(320.0, abs=0.05)
    assert by["L2.thickness"]["value"] == 500.0 - by["L1.thickness"]["value"]  # exact
    d = by["L2.thickness"]
    assert d["derived"] is True and d["expr"] == "500 - L1.thickness"
    assert d["stderr"] is None and d["vary"] is False
    assert by["L1.thickness"]["derived"] is False and by["L1.thickness"]["expr"] is None
    assert out["n_free"] == 1 and out["free"] == ["L1.thickness"]


@pytest.mark.parametrize(("edit", "message"), [
    ({"tie": "L1.sld"}, "both an expression and a tie"),
    ({"vary": True, "min": 0.0, "max": 1e-5}, "cannot also vary"),
    ({"expr": "Q9 + 1"}, "not a parameter of the model"),
    ({"expr": "L1.thickness +"}, "L2.sld"),
])
def test_expression_conflicts_name_the_parameter(edit: dict[str, Any], message: str) -> None:
    params = _base(**{"L2.sld": {"expr": "L1.sld*0.5", **edit}})
    chans = [_chan(sample_rows(100.0), None)]
    with pytest.raises(ValueError, match=message):
        fit_reflectivity(params, chans)


def test_two_derived_parameters_in_a_loop_are_refused() -> None:
    params = _base(**{"L1.sld": {"expr": "L2.sld"}, "L2.sld": {"expr": "L1.sld"}})
    with pytest.raises(ValueError, match="loop"):
        fit_reflectivity(params, [_chan(sample_rows(100.0), None)])


@pytest.mark.parametrize(("extra", "message"), [
    ([{"name": "S2.L1.knot0.sld", "value": 1e-6}], "graded layers belong to the first sample"),
    ([{"name": "S2.scale", "value": 1.0}], "scale/background any channel uses"),
    ([{"name": "S1.L1.sld", "value": 1e-6}], "first sample's parameters"),
    ([{"name": "S3.L1.sld", "value": 1e-6}], "no data set is assigned"),
    ([{"name": "S2.L7.sld", "value": 1e-6}], "same layer rows"),
])
def test_bad_sample_cells_are_refused(extra: list[dict[str, Any]], message: str) -> None:
    chans = [_chan(sample_rows(100.0), None), _chan(sample_rows(100.0), "S2")]
    with pytest.raises(ValueError, match=message):
        fit_reflectivity(_base(**NI_VARY) + extra, chans)


def test_a_sample_must_be_in_range() -> None:
    chans = [_chan(sample_rows(100.0), "S9")]
    with pytest.raises(ValueError, match="S2 to S8"):
        fit_reflectivity(_base(**NI_VARY), chans)


def test_a_mixture_can_be_combined_with_several_samples() -> None:
    """Was refused ("a mixture cannot be combined with several samples"); a second stack of
    its own values together with several data sets is taken since calc.refl_mixture learned the
    per data set cells (tests/test_refl_mixture_sets.py): the fit runs and reports the share."""
    params = _base(**NI_VARY) + [
        {"name": "B.L0.sld", "value": 0.0}, {"name": "B.L1.sld", "value": 2.07e-6},
        {"name": "mix.fraction", "value": 0.2}]
    chans = [_chan(sample_rows(100.0), None), _chan(sample_rows(100.0), "S2")]
    out = fit_reflectivity(params, chans, max_nfev=5)
    assert out["mixture"]["fraction"] == 0.2


def _same(old: Any, new: Any, path: str = "") -> None:
    if isinstance(old, dict):
        for k, v in old.items():
            assert k in new, f"{path}.{k} missing"
            if k == "stderr" and v is not None:
                # Rounding noise too on a noise-free fit (4e-14 on a 300 A layer, 1e-14 on another
                # BLAS), so it is held to the size of the value it belongs to.
                assert new[k] is not None, f"{path}.{k}"
                assert abs(v - new[k]) <= 1e-9 * abs(old["value"]), (f"{path}.{k}", v, new[k])
            elif k == "n_evaluations":  # how long the optimiser polishes noise depends on the BLAS
                assert new[k] > 0, f"{path}.{k}"
            elif k == "correlation":  # from finite differences: 4e-7 apart between BLAS kernels
                np.testing.assert_allclose(new[k], v, rtol=0, atol=1e-5)
            else:
                _same(v, new[k], f"{path}.{k}")
    elif isinstance(old, list):
        assert len(old) == len(new), path
        for i, (a, b) in enumerate(zip(old, new, strict=True)):
            _same(a, b, f"{path}[{i}]")
    elif isinstance(old, float):
        # The baseline is a noise-free fit: its chi-square, costs and residuals are rounding noise
        # (1e-24 here, 7e-26 on another BLAS), so they are compared absolutely. Physical values stay
        # relative and tight.
        noise = any(k in path for k in ("chi2", "residual", "cost", "sum_sq"))
        tol = {"rel_tol": 0.0, "abs_tol": 1e-9} if noise else {"rel_tol": 1e-9, "abs_tol": 1e-300}
        assert math.isclose(old, new, **tol), (path, old, new)
    else:
        assert old == new, path


def test_an_old_two_spin_payload_gives_the_response_it_gave_before() -> None:
    saved = json.loads((FIX / "refl_fit_two_spin_baseline.json").read_text())
    req = saved["request"]
    new = to_jsonable(fit_reflectivity(req["parameters"], req["channels"]))
    # The baseline predates the depth convention (distance from the substrate surface,
    # calc.sld_substrate): its profiles run from the ambient. Everything else is unchanged; the
    # profiles are the same curves read the other way round, the substrate surface at the summed
    # fitted film thickness.
    thick = [p["value"] for p in new["parameters"] if re.fullmatch(r"L\d+\.thickness", p["name"])]
    total = sum(thick)
    for prof in new["sld_profiles"]:
        z = [total - d for d in reversed(prof["z"])]
        assert z[0] == pytest.approx(-50.0) and z[-1] == pytest.approx(total + 50.0)
        prof["z"], prof["sld"] = z, list(reversed(prof["sld"]))
    _same(saved["response"], new)
    assert all(c["set"] == "S1" for c in new["curves"])


def test_a_graded_layer_is_shared_by_every_sample_with_its_own_thickness() -> None:
    # Constant knots make the graded layer a plain slab, so an independent Parratt can check it.
    params = [p for p in _base(**{"L1.thickness": {"value": 300.0, "vary": True, "min": 250.0,
                                                   "max": 350.0}})
              if p["name"] != "L1.sld"] + [
        {"name": "L1.knot0.sld", "value": 9.4e-6}, {"name": "L1.knot1.sld", "value": 9.4e-6},
        {"name": "S2.L1.thickness", "value": 250.0}]
    chans = [_chan(sample_rows(98.0), None), _chan(sample_rows(98.0, 250.0), "S2")]
    out = fit_reflectivity(params, chans, graded=[{"layer": 1, "slices": 6}])
    s2 = out["curves"][1]
    ref = parratt(np.array(s2["q"]), sample_rows(98.0, 250.0))
    assert np.max(np.abs(np.array(s2["model"]) / ref - 1)) < 1e-6
