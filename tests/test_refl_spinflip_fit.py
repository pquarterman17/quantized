"""Fitting polarised reflectivity with a non-collinear magnetisation (all four cross sections).

The engine itself is proved in test_refl_spinflip; here the model wiring: that an old
collinear model means exactly what it did, that a flip channel or a tilted layer switches to
the matrix engine, that thickness, msld and angle are recovered from noisy four-channel data
with honest error bars, that what the data cannot determine is said so, and what is refused.
"""

from __future__ import annotations

import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_graded import model_stack
from quantized.calc.reflectivity import parratt_refl

client = TestClient(app)
TRUTH = {"L1.thickness": 300.0, "L1.sld": 4.0e-6, "L1.msld": 1.5e-6, "L1.mangle": 40.0}
XS = {"++": "+", "--": "-", "+-": "+-", "-+": "-+", "+": "+", "-": "-"}


def _params(vary: bool = True, start: dict[str, float] | None = None,
            bounds: tuple[float, float] = (0.0, 180.0)) -> list[dict[str, Any]]:
    s = {**TRUTH, **(start or {})}
    return [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": s["L1.thickness"], "vary": vary, "min": 200, "max": 400},
        {"name": "L1.sld", "value": s["L1.sld"], "vary": vary, "min": 3e-6, "max": 5e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L1.msld", "value": s["L1.msld"], "vary": vary, "min": 0.5e-6, "max": 2.5e-6},
        {"name": "L1.mangle", "value": s["L1.mangle"], "vary": vary,
         "min": bounds[0], "max": bounds[1]},
        {"name": "L2.sld", "value": 2.07e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]


def _data(seed: int, chans: tuple[str, ...] = ("++", "+-", "-+", "--"), n: int = 70,
          params: list[dict[str, Any]] | None = None) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    q = np.geomspace(0.01, 0.2, n)
    curves = model_curves(params or _params(False), q.tolist(), [XS[c] for c in chans],
                          resolution=0.02)
    out = []
    for c, r in zip(chans, curves, strict=True):
        dr = 0.03 * r + 1e-6
        out.append({"q": q.tolist(), "r": (r + rng.normal(0, 1, n) * dr).tolist(),
                    "dr": dr.tolist(), "spin": XS[c], "resolution": 0.02, "label": c})
    return out


_START = {"L1.thickness": 280.0, "L1.mangle": 60.0, "L1.msld": 1.2e-6, "L1.sld": 4.2e-6}


def test_four_channel_fit_recovers_thickness_msld_and_angle_within_their_error_bars() -> None:
    pulls: list[float] = []
    for seed in range(10):
        res = fit_reflectivity(_params(True, _START), _data(100 + seed))
        assert res["success"] and not res["warnings"], res["warnings"]
        by = {p["name"]: p for p in res["parameters"]}
        for k, truth in TRUTH.items():
            assert by[k]["stderr"] and not by[k]["not_determined"]
            pulls.append((by[k]["value"] - truth) / by[k]["stderr"])
    p = np.asarray(pulls)
    # 40 pulls from a correct fit with honest errors: unit scatter, no bias
    assert np.abs(p).max() < 4.5, np.abs(p).max()
    assert 0.5 < float(np.sqrt(np.mean(p**2))) < 1.6
    assert abs(float(p.mean())) < 0.6


def test_the_curves_carry_their_spin_labels_and_follow_the_data() -> None:
    res = fit_reflectivity(_params(True, _START), _data(7))
    assert [c["spin"] for c in res["curves"]] == ["+", "+-", "-+", "-"]
    flip = res["curves"][1]
    assert max(flip["model"]) > 1e-3  # a real flip signal, not a zero curve


def test_a_flip_channel_alone_fixes_the_angle_up_to_its_sign() -> None:
    data = _data(3, ("+-", "-+"))
    res = fit_reflectivity(_params(True, _START, bounds=(-180.0, 180.0)), data)
    by = {p["name"]: p for p in res["parameters"]}
    assert abs(abs(by["L1.mangle"]["value"]) - 40.0) < 4 * by["L1.mangle"]["stderr"]
    assert any("sign of the angles" in w for w in res["warnings"])
    # bounded to one side the same data give a clean answer
    one = fit_reflectivity(_params(True, _START), data)
    assert not [w for w in one["warnings"] if "sign" in w]


def test_an_angle_the_data_cannot_see_is_not_determined_instead_of_given_an_error_bar() -> None:
    # msld held at 0: no magnetism, so its direction means nothing
    p = _params(True, _START)
    for s in p:
        if s["name"] == "L1.msld":
            s.update(value=0.0, vary=False, min=None, max=None)
    data = _data(5, ("+", "-"), params=p)
    res = fit_reflectivity(p, data)
    ang = next(x for x in res["parameters"] if x["name"] == "L1.mangle")
    assert ang["not_determined"] and ang["stderr"] is None
    assert any("L1.mangle" in w for w in res["warnings"])


def test_a_flip_signal_at_zero_angle_does_not_determine_the_angle() -> None:
    # no flip in the data, start on the field line: R+- ~ sin^2(angle) is flat there
    truth = _params(False, {"L1.mangle": 0.0})
    data = _data(11, ("+-", "-+"), params=truth)
    for d in data:  # measured flip: noise around zero
        d["dr"] = [2e-6] * len(d["r"])
        d["r"] = (np.random.default_rng(0).normal(0, 2e-6, len(d["r"]))).tolist()
    p = _params(True, {"L1.mangle": 0.0}, bounds=(-30.0, 30.0))
    for s in p:
        if s["name"] != "L1.mangle":
            s["vary"] = False
    res = fit_reflectivity(p, data)
    ang = next(x for x in res["parameters"] if x["name"] == "L1.mangle")
    assert ang["stderr"] is None and ang["not_determined"], ang
    assert any("L1.mangle" in w for w in res["warnings"])


def test_an_angle_within_two_error_bars_of_the_field_line_is_not_given_one() -> None:
    from quantized.calc.refl_model import ReflParams
    from quantized.calc.refl_spin_model import field_line_angles

    params = ReflParams(_params(True, {"L1.mangle": 3.0}))
    v = params.full(params.x0())
    i = params.index["L1.mangle"]
    held = np.zeros(len(params.names), dtype=bool)
    errs = np.full(len(params.names), np.nan)
    errs[i] = 1.4  # 3 deg is 2.1 sigma off the line
    assert field_line_angles(params, v, errs, held) == []
    errs[i] = 1.6
    assert field_line_angles(params, v, errs, held) == [i]
    v[i] = 178.0  # against the field is the same line
    assert field_line_angles(params, v, errs, held) == [i]


def test_an_old_collinear_model_keeps_the_scalar_engine_and_its_numbers() -> None:
    p = [s for s in _params(False) if s["name"] != "L1.mangle"]
    chans = [{"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": s} for s in ("+", "-", None)]
    assert model_stack(p, chans).matrix is False
    q = np.linspace(0.01, 0.2, 50)
    plus, minus = model_curves(p, q.tolist(), ["+", "-"], resolution=0.03)
    for got, sign in ((plus, 1.0), (minus, -1.0)):
        rows = [[0, 0, 0, 0], [300, 4e-6 + sign * 1.5e-6, 0, 5.0], [0, 2.07e-6, 0, 3.0]]
        np.testing.assert_array_equal(got, parratt_refl(q, rows, resolution=0.03))


@pytest.mark.parametrize(("angle", "sign"), [(0.0, 1.0), (180.0, -1.0)])
def test_a_fixed_angle_on_the_field_line_stays_scalar(angle: float, sign: float) -> None:
    p = _params(False, {"L1.mangle": angle})
    chans = [{"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": "+"}]
    assert model_stack(p, chans).matrix is False
    old = [s for s in p if s["name"] != "L1.mangle"]
    old = [{**s, "value": sign * s["value"]} if s["name"] == "L1.msld" else s for s in old]
    q = np.linspace(0.01, 0.2, 40)
    np.testing.assert_allclose(model_curves(p, q.tolist(), ["+"])[0],
                               model_curves(old, q.tolist(), ["+"])[0], rtol=1e-12)


def test_a_flip_channel_or_a_tilted_angle_switches_to_the_matrix_engine() -> None:
    chans = [{"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": "+"}]
    assert model_stack(_params(False), chans).matrix is True  # angle 40
    flip = [*chans, {"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": "-+"}]
    assert model_stack(_params(False, {"L1.mangle": 0.0}), flip).matrix is True
    # a varying angle counts as tilted even while it sits on the field line
    assert model_stack(_params(True, {"L1.mangle": 0.0}), chans).matrix is True


def test_the_scalar_and_matrix_engines_agree_on_a_collinear_model() -> None:
    q = np.linspace(0.01, 0.2, 60)
    fixed = _params(False, {"L1.mangle": 0.0})
    scalar = model_curves(fixed, q.tolist(), ["+", "-"], resolution=0.02)
    flipper = [{**s} for s in fixed]
    chans = [{"q": q, "r": np.ones_like(q), "spin": s, "resolution": 0.02}
             for s in ("+", "-", "+-")]
    stack = model_stack(flipper, chans)
    assert stack.matrix
    from quantized.calc.refl_fit import channel_model
    from quantized.calc.refl_model import ReflChannel, ReflParams
    params = ReflParams(flipper)
    v = params.full(np.zeros(0))
    mask = np.ones(q.size, dtype=bool)
    got = [channel_model(ReflChannel(c, i), params, v, stack, mask) for i, c in enumerate(chans)]
    np.testing.assert_allclose(got[0], scalar[0], rtol=2e-5, atol=1e-15)
    np.testing.assert_allclose(got[1], scalar[1], rtol=2e-5, atol=1e-15)
    assert float(np.max(got[2])) < 1e-15


def test_scale_and_background_reach_a_flip_channel() -> None:
    p = _params(False) + [{"name": "scale", "value": 0.7}, {"name": "background", "value": 3e-6}]
    base = model_curves(_params(False), [0.03, 0.06, 0.1], ["+-"])[0]
    got = model_curves(p, [0.03, 0.06, 0.1], ["+-"])[0]
    np.testing.assert_allclose(got, 0.7 * base + 3e-6, rtol=1e-12)


def test_refusals_say_what_they_cannot_do() -> None:
    flip = [{"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": "+-"}]
    graded_p = [s for s in _params(False) if s["name"] not in ("L1.sld",)] + [
        {"name": "L1.knot0.sld", "value": 3e-6}, {"name": "L1.knot1.sld", "value": 5e-6}]
    # graded layers and a second stack used to be refused here; they are computed now
    # (tests/test_refl_flip_mixture.py), so the stacks build and use the matrix engine
    assert model_stack(graded_p, flip, [{"layer": 1}]).matrix
    mix = _params(False) + [{"name": "mix.fraction", "value": 0.2},
                            {"name": "B.L0.sld", "value": 0.0}, {"name": "B.L1.sld", "value": 2e-6}]
    assert model_stack(mix, flip).matrix
    nonmag = [s for s in _params(False) if s["name"] not in ("L1.msld", "L1.mangle")]
    with pytest.raises(ValueError, match="needs a magnetic layer"):
        model_stack(nonmag, flip)
    no_msld = [s for s in _params(True) if s["name"] != "L1.msld"]
    with pytest.raises(ValueError, match="no effect without L1.msld"):
        model_stack(no_msld, [{"q": [0.02, 0.05], "r": [1.0, 1.0], "spin": "+"}])
    with pytest.raises(ValueError, match="polarised"):
        model_stack(_params(True), [{"q": [0.02, 0.05], "r": [1.0, 1.0]}])
    with pytest.raises(ValueError, match="spin must be"):
        fit_reflectivity(_params(False), [{"q": [0.02, 0.05, 0.1], "r": [1, 1, 1],
                                           "dr": [0.1] * 3, "spin": "++"}])


def test_timing_of_four_channels_against_two() -> None:
    def run(chans: tuple[str, ...]) -> float:
        data = _data(1, chans)
        t = time.perf_counter()
        fit_reflectivity(_params(True, _START), data)
        return time.perf_counter() - t

    two, four = run(("++", "--")), run(("++", "+-", "-+", "--"))
    assert four < 10 * two + 1.0  # loose backstop; the shared cross sections keep it near 1x


def _api_body() -> dict[str, Any]:
    return {"parameters": _params(True, _START), "channels": _data(21), "weighting": "dr"}


def test_the_fit_route_accepts_flip_channels_and_returns_them() -> None:
    r = client.post("/api/reflectivity/fit", json=_api_body())
    assert r.status_code == 200, r.text
    out = r.json()
    assert [c["spin"] for c in out["curves"]] == ["+", "+-", "-+", "-"]
    by = {p["name"]: p for p in out["parameters"]}
    assert by["L1.mangle"]["value"] == pytest.approx(40.0, abs=1.5)
    assert {p["spin"] for p in out["sld_profiles"]} == {"+", "-"}


def test_the_fit_route_accepts_a_flip_channel_with_a_graded_layer() -> None:
    body = _api_body()
    body["parameters"] = [s for s in body["parameters"] if s["name"] != "L1.sld"] + [
        {"name": "L1.knot0.sld", "value": 3.5e-6, "vary": True, "min": 3e-6, "max": 5e-6},
        {"name": "L1.knot1.sld", "value": 4.5e-6, "vary": True, "min": 3e-6, "max": 5e-6}]
    body["graded"] = [{"layer": 1}]
    r = client.post("/api/reflectivity/fit", json=body)  # refused ("yet") before graded slabs
    assert r.status_code == 200, r.text            # carried an angle
    assert r.json()["magnetic_profiles"]


def test_the_route_refuses_an_unknown_spin() -> None:
    body = _api_body()
    body["channels"][0]["spin"] = "++"
    assert client.post("/api/reflectivity/fit", json=body).status_code == 422


def test_dream_samples_a_flip_model_and_returns_bands_for_every_channel() -> None:
    body = {**_api_body(), "samples": 300, "burn": 20, "pop": 5, "seed": 3, "band_draws": 20,
            "centre": {k: v for k, v in TRUTH.items()}}
    body["channels"] = body["channels"][:3]  # ++, +-, -+
    r = client.post("/api/reflectivity/dream", json=body)
    assert r.status_code == 200, r.text
    job = r.json()["job_id"]
    end = time.monotonic() + 120
    while time.monotonic() < end:
        status = client.get(f"/api/jobs/{job}").json()["status"]
        if status in ("done", "error", "cancelled"):
            break
        time.sleep(0.05)
    assert status == "done"
    out = client.get(f"/api/jobs/{job}/result").json()["result"]
    assert [b["spin"] for b in out["r_bands"]] == ["+", "+-", "-+"]
    assert [p["name"] for p in out["parameters"]][-1] == "L1.mangle"
    lo, hi = next(p for p in out["parameters"] if p["name"] == "L1.mangle")["interval95"]
    assert lo < 40.0 < hi
