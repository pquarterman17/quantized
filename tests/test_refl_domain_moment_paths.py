"""The second domain as one factor and one angle through every path a model takes: evaluate,
fit, profiles, DREAM bands, repeat blocks with and without drift in both stacks, graded
refusals, error propagation and what a fit says when the data cannot decide."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_moment_build import SPINS
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_dream import sample_reflectivity
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity, model_curves
from test_refl_domain_moment_fit import FREE_FIRST, _data, _model

Q = np.geomspace(0.01, 0.2, 50).tolist()


def _block(drift: bool, th: float = 30.0) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """A magnetic bilayer repeated 6 times on silicon, in both stacks (the second tied)."""
    first: list[dict[str, Any]] = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": 40.0}, {"name": "L1.sld", "value": 4e-6},
        {"name": "L1.roughness", "value": 3.0}, {"name": "L1.msld", "value": 1.4e-6},
        {"name": "L1.mangle", "value": th},
        {"name": "L2.thickness", "value": 25.0}, {"name": "L2.sld", "value": 2.5e-6},
        {"name": "L2.roughness", "value": 2.0}, {"name": "L2.msld", "value": -0.5e-6},
        {"name": "L2.mangle", "value": th},
        {"name": "L3.sld", "value": 2.07e-6}, {"name": "L3.roughness", "value": 3.0},
        {"name": "repeat1.top_roughness", "value": 4.0},
    ]
    if drift:
        first += [{"name": "repeat1.thickness_drift", "value": 0.05},
                  {"name": "repeat1.roughness_drift", "value": 0.5}]
    rep = [{"first": 1, "last": 2, "count": 6, "stack": "A"},
           {"first": 1, "last": 2, "count": 6, "stack": "B"}]
    return first, rep


def _second(first: list[dict[str, Any]], f: float, a: float, share: float, hand: bool
            ) -> list[dict[str, Any]]:
    rows = moment_domain(first, scale=f, angle=a, share=share)
    rows = [{**r, "vary": False} for r in rows]
    for p in first:
        if p["name"].startswith("repeat1."):
            rows.append({"name": "B." + p["name"], "value": p["value"], "tie": p["name"]})
    if not hand:
        return rows
    typed = [r for r in rows if not r["name"].startswith("mix.moment")]
    msld = {p["name"]: p["value"] for p in first if p["name"].endswith(".msld")}
    for name, m in msld.items():
        typed.append({"name": f"B.{name}".replace("msld", "msld"), "value": m})
    out = []
    for r in typed:
        if r["name"].endswith(".msld"):
            out.append({"name": r["name"], "value": f * msld[r["name"][2:]]})
            out.append({"name": r["name"].replace("msld", "mangle"), "value": a})
        else:
            out.append(r)
    seen: set[str] = set()
    return [r for r in out if not (r["name"] in seen or seen.add(r["name"]))]


@pytest.mark.parametrize("drift", [False, True])
@pytest.mark.parametrize(("f", "a"), [(0.6, 70.0), (-0.8, 25.0), (1.0, 90.0), (0.0, 40.0)])
def test_repeat_blocks_with_and_without_drift_in_both_stacks(drift: bool, f: float, a: float
                                                             ) -> None:
    first, rep = _block(drift)
    mixed = model_curves(first + _second(first, f, a, 0.3, False), Q, SPINS, repeats=rep)
    typed = model_curves(first + _second(first, f, a, 0.3, True), Q, SPINS, repeats=rep)
    for x, y in zip(mixed, typed, strict=True):
        np.testing.assert_allclose(x, y, rtol=1e-12, atol=0)


def _fit_body(truth: list[dict[str, Any]], free: tuple[str, ...], start: dict[str, float],
              seed: int, **kw: Any) -> dict[str, Any]:
    return {"parameters": _model(free=free, start=start, **kw), "channels": _data(truth, seed)}


def test_evaluate_equals_a_fit_with_everything_fixed_and_profiles_follow_the_moment() -> None:
    truth = _model(th=25.0, share=0.3, f=-0.7, a=40.0, free=())
    data = _data(truth, 3)
    ev = evaluate_reflectivity(truth, data)
    fixed = fit_reflectivity(truth, data)
    assert ev["chi2"] == pytest.approx(fixed["chi2"], rel=1e-12)
    for a, b in zip(ev["curves"], fixed["curves"], strict=True):
        np.testing.assert_allclose(a["model"], b["model"], rtol=1e-12, atol=0)
    prof = ev["magnetic_profiles"]
    assert [p["stack"][:7] for p in prof] == ["stack 1", "stack 2"]
    film = [i for i, z in enumerate(prof[0]["z"]) if 20 < z < 190]
    m1 = np.array(prof[0]["magnetic"])[film]
    m2 = np.array(prof[1]["magnetic"])[film]
    np.testing.assert_allclose(m2, -0.7 * m1, rtol=1e-9)
    assert {prof[1]["angle"][i] for i in film} == {40.0}
    assert {prof[0]["angle"][i] for i in film} == {25.0}


def test_the_result_names_the_factor_and_the_angle_with_their_errors() -> None:
    truth = _model(th=0.0, share=0.3, f=0.7, a=90.0, free=())
    free = (*FREE_FIRST, "mix.fraction", "mix.moment_scale")
    fit = fit_reflectivity(_model(th=0.0, share=0.3, f=0.7, a=90.0, free=free, start={
        "L1.thickness": 280.0, "L1.sld": 4.2e-6, "L1.msld": 1.2e-6, "mix.moment_scale": 0.5}),
        _data(truth, 5))
    mix = fit["mixture"]
    assert mix["moment_scale"] == pytest.approx(0.7, abs=4 * mix["moment_scale_stderr"])
    assert mix["moment_angle"] == 90.0 and mix["moment_angle_stderr"] is None
    assert mix["moment_scale_stderr"] > 0 and mix["fraction"] > 0


def test_graded_first_layer_and_a_domain_is_refused_in_plain_words() -> None:
    first = [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 100.0},
             {"name": "L1.knot0.sld", "value": 3e-6}, {"name": "L1.knot1.sld", "value": 4e-6},
             {"name": "L1.roughness", "value": 3.0}, {"name": "L1.msld", "value": 1e-6},
             {"name": "L2.sld", "value": 2.07e-6}, {"name": "L2.roughness", "value": 3.0}]
    model = first + moment_domain([p for p in first if "knot" not in p["name"]
                                   and p["name"] != "L1.sld"] + [{"name": "L1.sld", "value": 3e-6}])
    with pytest.raises(ValueError, match="L1.sld"):
        model_curves(model, Q, SPINS, graded=[{"layer": 1, "slices": 6, "method": "linear"}])


def test_dream_gives_bands_for_both_stacks_and_says_what_the_data_cannot_fix() -> None:
    pytest.importorskip("bumps")
    truth = _model(th=0.0, share=0.3, f=0.7, a=60.0, free=())
    free = (*FREE_FIRST, "mix.fraction", "mix.moment_scale")
    out = sample_reflectivity(
        _model(th=0.0, share=0.3, f=0.7, a=60.0, free=free,
               start={"mix.moment_scale": 0.5}), _data(truth, 9), samples=1200, burn=20, pop=4,
        band_draws=20, seed=1)
    bands = out["magnetic_bands"]
    assert [b["stack"] for b in bands] == ["stack 1", "stack 2"]
    film = [i for i, z in enumerate(bands[1]["z"]) if 20 < z < 190]
    assert all(abs(bands[1]["angle"]["median"][i] - 60.0) < 1e-9 for i in film)
    scale = np.array(bands[1]["magnetic"]["median"])[film] / np.array(
        bands[0]["magnetic"]["median"])[film]
    assert np.all(scale > 0.3) and np.all(scale < 1.0)
    assert {p["name"] for p in out["parameters"]} >= {"mix.moment_scale", "mix.fraction"}


def _warnings(truth_kw: dict[str, Any], free: tuple[str, ...], start: dict[str, float],
              **bounds: tuple[float, float]) -> tuple[dict[str, Any], list[str]]:
    truth = _model(**truth_kw, free=())
    model = _model(**truth_kw, free=free, start=start)
    for p in model:
        if p["name"] in bounds:
            p["min"], p["max"] = bounds[p["name"]]
    fit = fit_reflectivity(model, _data(truth, 21))
    return {p["name"]: p for p in fit["parameters"]}, fit["warnings"]


def test_equal_moments_leave_the_share_and_both_angles_undetermined() -> None:
    by, warn = _warnings(dict(th=25.0, share=0.35, f=1.0, a=60.0),
                         ("L1.mangle", "mix.fraction", "mix.moment_angle"),
                         {"L1.mangle": 35.0, "mix.fraction": 0.3, "mix.moment_angle": 50.0})
    assert any("same size of moment" in w for w in warn)
    for name in ("L1.mangle", "mix.fraction", "mix.moment_angle"):
        assert by[name]["stderr"] is None and by[name]["not_determined"], name


def test_a_factor_of_zero_leaves_the_angle_undetermined_and_says_so() -> None:
    by, warn = _warnings(dict(th=0.0, share=0.3, f=0.0, a=60.0),
                         ("mix.fraction", "mix.moment_angle"),
                         {"mix.moment_angle": 45.0, "mix.fraction": 0.2})
    assert any(w.startswith("the second domain has no moment") for w in warn)
    assert by["mix.moment_angle"]["stderr"] is None and by["mix.moment_angle"]["not_determined"]


def test_the_sign_of_the_moment_at_90_degrees_is_said_and_bounding_it_removes_the_note() -> None:
    kw = dict(th=0.0, share=0.3, f=0.7, a=90.0)
    free = ("mix.fraction", "mix.moment_scale")
    start = {"mix.fraction": 0.2, "mix.moment_scale": 0.5}
    by, warn = _warnings(kw, free, start)
    assert any("sign of the moment of the second domain at 90 degrees" in w for w in warn)
    assert by["mix.moment_scale"]["stderr"]  # the value is fixed up to its sign: error kept
    _, warn = _warnings(kw, free, start, **{"mix.moment_scale": (0.0, 1.0)})
    assert not any("sign of the moment" in w for w in warn)


def test_a_reversed_domain_along_the_field_is_found_by_the_sign_of_the_factor() -> None:
    by, warn = _warnings(dict(th=0.0, share=0.35, f=-0.7, a=0.0),
                         ("mix.fraction", "mix.moment_scale"),
                         {"mix.fraction": 0.25, "mix.moment_scale": -0.3})
    scale = by["mix.moment_scale"]
    assert scale["value"] == pytest.approx(-0.7, abs=4 * scale["stderr"])
    assert not any("sign of the moment" in w for w in warn)
