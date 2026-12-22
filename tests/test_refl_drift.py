"""Linear drift of a repeat block (``calc/refl_drift``, ``calc/refl_period``).

Evidence that is not the code agreeing with itself:
* the drifted block against the SAME stack written out row by row, every period's thickness
  and roughness computed in this file from the stated rule, over 1,000+ seeded random stacks
  (plain, spin-resolved, spin matrix engine, with and without resolution);
* drift 0, or no drift parameter, is the existing fast path and the same numbers bit for bit;
* the refusals (a thickness or roughness that would go negative) happen before any fit.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity, model_curves
from quantized.calc.refl_graded import model_stack
from quantized.calc.refl_period import expand_rows, reflect_rows

SUB_SLD = 2.07e-6


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _u(p: int, n: int) -> float:
    return 0.0 if n == 1 else (p - (n - 1) / 2) / (n - 1)


def _random_stack(rng: np.random.Generator, magnetic: bool) -> dict[str, Any]:
    n_cap = int(rng.integers(0, 2))
    size = int(rng.integers(1, 4))
    count = int(rng.integers(1, 9))
    layers = []
    for _ in range(n_cap + size):
        layers.append({"d": float(rng.uniform(8, 60)), "sld": float(rng.uniform(-1, 6)) * 1e-6,
                       "isld": float(rng.choice([0.0, rng.uniform(0, 3e-7)])),
                       "sig": float(rng.uniform(2.0, 6.0)),
                       "msld": float(rng.uniform(0, 3e-6)) if magnetic else 0.0})
    return {"layers": layers, "n_cap": n_cap, "size": size, "count": count,
            "td": float(rng.uniform(-0.8, 0.8)), "sd": float(rng.uniform(-3.0, 3.0)),
            "top": None if rng.random() < 0.7 else float(rng.uniform(0.5, 5.0)),
            "sub_sig": float(rng.uniform(0, 4))}


def _layer_params(i: int, L: dict[str, float], magnetic: bool) -> list[dict[str, Any]]:
    out = [_p(f"L{i}.thickness", L["d"]), _p(f"L{i}.sld", L["sld"]),
           _p(f"L{i}.isld", L["isld"]), _p(f"L{i}.roughness", L["sig"])]
    if magnetic:
        out.append(_p(f"L{i}.msld", L["msld"]))
    return out


def _models(s: dict[str, Any], magnetic: bool
            ) -> tuple[tuple[list[dict[str, Any]], list[dict[str, Any]]], list[dict[str, Any]]]:
    """``((drifted parameters, repeats), explicit parameters)`` of one random stack."""
    n_cap, size, count = s["n_cap"], s["size"], s["count"]
    tail = [_p("scale", 1.0), _p("background", 1e-7)]
    ps: list[dict[str, Any]] = [_p("L0.sld", 0.0)]
    for i, L in enumerate(s["layers"], start=1):
        ps += _layer_params(i, L, magnetic)
    n = len(s["layers"]) + 1
    ps += [_p(f"L{n}.sld", SUB_SLD), _p(f"L{n}.roughness", s["sub_sig"])] + tail
    first, last = n_cap + 1, n_cap + size
    drifted = list(ps)
    reps = [{"first": first, "last": last, "count": count}]
    drifted += [_p("repeat1.thickness_drift", s["td"]), _p("repeat1.roughness_drift", s["sd"])]
    if s["top"] is not None:
        drifted.append(_p("repeat1.top_roughness", s["top"]))
    # The same stack row by row: every period's numbers from the rule in the module header.
    exp: list[dict[str, Any]] = [_p("L0.sld", 0.0)]
    row = 1
    for i in range(1, first):
        exp += _layer_params(row, s["layers"][i - 1], magnetic)
        row += 1
    for p in range(count):
        for j in range(size):
            L = dict(s["layers"][n_cap + j])
            L["d"] = L["d"] * (1.0 + s["td"] * _u(p, count))
            L["sig"] = L["sig"] + s["sd"] * _u(p, count)
            if p == 0 and j == 0 and s["top"] is not None:
                L["sig"] = s["top"]
            exp += _layer_params(row, L, magnetic)
            row += 1
    for i in range(last + 1, n):
        exp += _layer_params(row, s["layers"][i - 1], magnetic)
        row += 1
    exp += [_p(f"L{row}.sld", SUB_SLD), _p(f"L{row}.roughness", s["sub_sig"])] + tail
    return (drifted, reps), exp


def test_drifted_block_equals_the_stack_written_out_row_by_row() -> None:
    rng = np.random.default_rng(20261222)
    q = np.linspace(0.01, 0.25, 40)
    worst = 0.0
    n_done = 0
    for k in range(1100):
        kind = k % 4  # 0 plain, 1 spin pair, 2 spin matrix engine, 3 plain with resolution
        s = _random_stack(rng, magnetic=kind in (1, 2))
        # keep every period's roughness non-negative: the rule the models enforce
        floor = min(L["sig"] for L in s["layers"][s["n_cap"]:])
        s["sd"] = float(np.clip(s["sd"], -1.9 * floor, 1.9 * floor))
        if s["top"] is not None:
            s["top"] = max(s["top"], 0.1)
        (drifted, reps), exp = _models(s, magnetic=kind in (1, 2))
        spins: list[str | None] = [None] if kind in (0, 3) else (
            ["+", "-"] if kind == 1 else ["+", "+-"])
        res = 0.03 if kind == 3 else None
        a = model_curves(drifted, q.tolist(), spins, repeats=reps, resolution=res)
        b = model_curves(exp, q.tolist(), spins, resolution=res)
        for x, y in zip(a, b, strict=True):
            worst = max(worst, float(np.max(np.abs(x - y) / np.maximum(np.abs(y), 1e-300))))
        n_done += 1
    assert n_done >= 1000
    assert worst < 1e-10, worst


def _model(count: int = 6, **extra: float) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 30.0), _p("L1.sld", 4e-6),
          _p("L1.roughness", 3.0), _p("L2.thickness", 15.0), _p("L2.sld", 1e-6),
          _p("L2.roughness", 2.0), _p("L3.sld", SUB_SLD), _p("L3.roughness", 2.5),
          _p("scale", 1.0), _p("background", 0.0)]
    ps += [_p(k.replace("__", "."), v) for k, v in extra.items()]
    return ps, [{"first": 1, "last": 2, "count": count}]


def test_zero_or_absent_drift_is_the_same_numbers_bit_for_bit() -> None:
    q = np.linspace(0.01, 0.3, 80).tolist()
    ps, reps = _model()
    base = model_curves(ps, q, [None], repeats=reps, resolution=0.02)[0]
    ps0, _ = _model(repeat1__thickness_drift=0.0, repeat1__roughness_drift=0.0)
    zero = model_curves(ps0, q, [None], repeats=reps, resolution=0.02)[0]
    assert np.array_equal(base, zero)


def test_zero_drift_does_not_write_the_block_out(monkeypatch: pytest.MonkeyPatch) -> None:
    import quantized.calc.refl_period as period

    def boom(*a: Any, **k: Any) -> None:
        raise AssertionError("a block without drift must take the matrix-power path")

    monkeypatch.setattr(period, "explode_drifted", boom)
    rows = np.array([[0, 0, 0, 0], [30, 4e-6, 0, 3], [15, 1e-6, 0, 2], [0, 2e-6, 0, 2]], float)
    out = reflect_rows(np.linspace(0.02, 0.2, 9), rows, [(1, 2, 5, None)])
    assert np.all(np.isfinite(out))


def test_mean_period_is_the_listed_one_and_ends_differ_by_the_drift() -> None:
    rows = np.array([[0, 0, 0, 0], [30, 4e-6, 0, 3], [15, 1e-6, 0, 2], [0, 2e-6, 0, 2]], float)
    wide = expand_rows(rows, [(1, 2, 7, None, 0.2, 1.0)])
    t = wide[1:-1:2, 0]
    assert t.shape == (7,)
    assert t.mean() == pytest.approx(30.0, rel=1e-12)
    assert (t[-1] - t[0]) / 30.0 == pytest.approx(0.2, rel=1e-12)
    s = wide[1:-1:2, 3]
    assert s.mean() == pytest.approx(3.0, rel=1e-12) and s[-1] - s[0] == pytest.approx(1.0)


def test_two_blocks_one_drifted_other_not() -> None:
    ps = [_p("L0.sld", 0.0)]
    for i in range(1, 5):
        ps += [_p(f"L{i}.thickness", 20.0 + 3 * i), _p(f"L{i}.sld", (i % 3) * 2e-6),
               _p(f"L{i}.roughness", 3.0)]
    ps += [_p("L5.sld", SUB_SLD), _p("L5.roughness", 2.0), _p("scale", 1.0),
           _p("background", 0.0), _p("repeat2.thickness_drift", 0.3)]
    reps = [{"first": 1, "last": 2, "count": 4}, {"first": 3, "last": 4, "count": 5}]
    q = np.linspace(0.01, 0.3, 50)
    got = model_curves(ps, q.tolist(), [None], repeats=reps)[0]
    rows = np.array([[0, 0, 0, 0]] + [[20.0 + 3 * i, (i % 3) * 2e-6, 0, 3.0]
                                      for i in range(1, 5)] + [[0, SUB_SLD, 0, 2.0]])
    wide = expand_rows(rows, [(1, 2, 4, None), (3, 4, 5, None, 0.3, 0.0)])
    from quantized.calc.reflectivity import parratt_refl
    want = parratt_refl(q, wide)
    assert np.allclose(got, want, rtol=1e-10, atol=0)


@pytest.mark.parametrize("extra,match", [
    ({"repeat1__thickness_drift": 2.0}, "between -2 and 2"),
    ({"repeat1__thickness_drift": -3.0}, "between -2 and 2"),
    ({"repeat1__roughness_drift": 6.0}, "at least half"),   # L2 roughness is 2.0
    ({"repeat1__roughness_drift": float("nan")}, "finite"),
])
def test_refuses_a_drift_that_goes_negative(extra: dict[str, float], match: str) -> None:
    ps, reps = _model(**extra)
    with pytest.raises(ValueError, match=match):
        model_stack(ps, [{"q": [0.1], "r": [1.0]}], None, reps)


def test_refuses_thickness_bounds_that_allow_it_and_a_stray_drift() -> None:
    ps, reps = _model()
    ps.append(_p("repeat1.thickness_drift", 0.1, vary=True, min=-0.5, max=2.5))
    with pytest.raises(ValueError, match="between -2 and 2"):
        model_stack(ps, [{"q": [0.1], "r": [1.0]}], None, reps)
    ps2, _ = _model(repeat3__thickness_drift=0.1)
    with pytest.raises(ValueError, match="no repeat block 3"):
        model_stack(ps2, [{"q": [0.1], "r": [1.0]}], None, reps)


def test_refuses_a_roughness_drift_on_a_graded_layer() -> None:
    ps, reps = _model(repeat1__roughness_drift=1.0)
    ps = [p for p in ps if p["name"] != "L1.sld"]
    ps += [_p("L1.knot0.sld", 3e-6), _p("L1.knot1.sld", 5e-6)]
    with pytest.raises(ValueError, match="graded"):
        model_stack(ps, [{"q": [0.1], "r": [1.0]}], [{"layer": 1, "slices": 4}], reps)


def test_evaluate_and_profile_follow_the_drift() -> None:
    ps, reps = _model(repeat1__thickness_drift=0.4)
    q = np.linspace(0.01, 0.2, 30)
    ch = [{"q": q.tolist(), "r": np.ones(30).tolist(), "dr": np.ones(30).tolist()}]
    out = evaluate_reflectivity(ps, ch, repeats=reps)
    flat = evaluate_reflectivity(_model()[0], ch, repeats=reps)
    z = np.array(out["sld_profiles"][0]["z"])
    zf = np.array(flat["sld_profiles"][0]["z"])
    assert out["chi2"] != flat["chi2"]
    assert z.size and zf.size
    # same mean period, so the same total film thickness: the profile's film depth matches
    assert (z.max() - z.min()) == pytest.approx(zf.max() - zf.min(), rel=0.01)


def test_fit_reports_the_drift_with_an_error() -> None:
    ps, reps = _model(repeat1__thickness_drift=0.05)
    rng = np.random.default_rng(3)
    q = np.linspace(0.01, 0.25, 160)
    truth = _model(repeat1__thickness_drift=0.15)[0]
    r = model_curves(truth, q.tolist(), [None], repeats=reps)[0]
    dr = 0.05 * r
    ch = [{"q": q.tolist(), "r": (r + rng.normal(0, dr)).tolist(), "dr": dr.tolist()}]
    for p in ps:
        if p["name"] == "repeat1.thickness_drift":
            p.update(vary=True, min=-0.5, max=0.5)
    res = fit_reflectivity(ps, ch, repeats=reps)
    d = next(p for p in res["parameters"] if p["name"] == "repeat1.thickness_drift")
    assert d["vary"] and d["stderr"] is not None
    assert abs(d["value"] - 0.15) < 5 * d["stderr"]


def test_drifted_block_matches_refl1d_on_the_same_stack() -> None:
    """refl1d's own engine on the stack written out period by period (tools/freeze_refl_drift_
    fixture.py; refl1d is only the oracle for the curve, the rule is the one in the header)."""
    import json
    from pathlib import Path

    doc = json.loads((Path(__file__).parent / "golden" / "refl_drift_refl1d.json")
                     .read_text(encoding="utf-8"))
    for name, c in doc["cases"].items():
        ps = [_p("L0.sld", 0.0)]
        i = 1
        if c["cap"]:
            d, sld, isld, sig = c["cap"]
            ps += [_p("L1.thickness", d), _p("L1.sld", sld * 1e-6), _p("L1.isld", isld * 1e-6),
                   _p("L1.roughness", sig)]
            i = 2
        first = i
        for d, sld, isld, sig in c["period"]:
            ps += [_p(f"L{i}.thickness", d), _p(f"L{i}.sld", sld * 1e-6),
                   _p(f"L{i}.isld", isld * 1e-6), _p(f"L{i}.roughness", sig)]
            i += 1
        ps += [_p(f"L{i}.sld", c["sub"][0] * 1e-6), _p(f"L{i}.isld", c["sub"][1] * 1e-6),
               _p(f"L{i}.roughness", c["sub"][2]), _p("scale", 1.0), _p("background", 0.0),
               _p("repeat1.thickness_drift", c["t_drift"]),
               _p("repeat1.roughness_drift", c["s_drift"])]
        reps = [{"first": first, "last": i - 1, "count": c["count"]}]
        got = model_curves(ps, c["q"], [None], repeats=reps)[0]
        want = np.array(c["refl1d"])
        assert np.allclose(got, want, rtol=1e-6, atol=1e-14), name


def test_recovers_a_known_drift_from_noisy_data_pulls_are_unit() -> None:
    """200 noise seeds: the fitted drifts fall within their own errors (mean near 0, spread
    near 1). Measured 2026-12-22: thickness 0.05 / 1.01, roughness 0.01 / 1.01."""
    q = np.linspace(0.01, 0.25, 200)
    truth, reps = _model(10, repeat1__thickness_drift=0.12, repeat1__roughness_drift=1.0)
    r = model_curves(truth, q.tolist(), [None], repeats=reps)[0]
    dr = 0.04 * r
    pulls: list[tuple[float, float]] = []
    for seed in range(200):
        rng = np.random.default_rng(seed)
        ch = [{"q": q.tolist(), "r": (r + rng.normal(0, dr)).tolist(), "dr": dr.tolist()}]
        ps, _ = _model(10, repeat1__thickness_drift=0.0, repeat1__roughness_drift=0.0)
        for p in ps:
            if p["name"] == "repeat1.thickness_drift":
                p.update(vary=True, min=-0.6, max=0.6)
            elif p["name"] == "repeat1.roughness_drift":
                p.update(vary=True, min=-3.0, max=3.0)
            elif p["name"] in ("L1.thickness", "L2.thickness"):
                p.update(vary=True, min=p["value"] * 0.8, max=p["value"] * 1.2)
        out = {p["name"]: p for p in fit_reflectivity(ps, ch, repeats=reps)["parameters"]}
        a, b = out["repeat1.thickness_drift"], out["repeat1.roughness_drift"]
        assert a["stderr"] and b["stderr"]
        pulls.append(((a["value"] - 0.12) / a["stderr"], (b["value"] - 1.0) / b["stderr"]))
    arr = np.array(pulls)
    assert np.all(np.abs(arr.mean(axis=0)) < 0.3)
    assert np.all((arr.std(axis=0, ddof=1) > 0.85) & (arr.std(axis=0, ddof=1) < 1.15))


def test_a_fitted_point_with_a_clipped_roughness_says_so() -> None:
    """A roughness drift can move to where a period would get a negative roughness during a
    fit: the engine holds it at 0 and the warning names the drift (never silent)."""
    from quantized.calc.refl_drift import drift_notes

    rows = np.array([[0, 0, 0, 0], [30, 4e-6, 0, 0.4], [15, 1e-6, 0, 2.0], [0, 2e-6, 0, 2]], float)
    assert drift_notes([("", rows, [(1, 2, 5, None)])]) == []
    notes = drift_notes([("", rows, [(1, 2, 5, None, 0.0, 1.0)]), ("B.", rows,
                                                                    [(1, 2, 5, None, 2.0, 0.0)])])
    assert len(notes) == 2
    assert "repeat1.roughness_drift" in notes[0] and "held at 0" in notes[0]
    assert notes[1].startswith("B.repeat1.thickness_drift")
    ps, reps = _model(repeat1__roughness_drift=1.0)
    ps = [{**p, "value": 0.4} if p["name"] == "L2.roughness" else p for p in ps]
    with pytest.raises(ValueError, match="at least half"):
        model_stack(ps, [{"q": [0.1], "r": [1.0]}], None, reps)


def _curve_of(ps: list[dict[str, Any]], channels: list[dict[str, Any]],
              reps: list[dict[str, Any]] | None) -> list[np.ndarray]:
    """The model curve of each channel (what a fit and /evaluate both use)."""
    q = np.asarray(channels[0]["q"])
    out = evaluate_reflectivity([{**p, "vary": False} for p in ps],
                                [{**c, "r": np.ones(q.size).tolist(),
                                  "dr": np.ones(q.size).tolist()} for c in channels],
                                repeats=reps)
    return [np.asarray(c["model"]) for c in out["curves"]]


def test_a_mixture_and_several_samples_carry_the_drift() -> None:
    import copy

    rng = np.random.default_rng(7)
    q = np.linspace(0.01, 0.25, 40).tolist()
    for _ in range(30):
        s = _random_stack(rng, magnetic=False)
        floor = min(L["sig"] for L in s["layers"][s["n_cap"]:])
        s["sd"] = float(np.clip(s["sd"], -1.9 * floor, 1.9 * floor))
        s["top"] = None
        (drifted, reps), exp = _models(s, magnetic=False)
        # a mixture: the second stack is the drifted block (B.repeat1.*), compared with it written out
        second = [dict(p, name="B." + p["name"]) for p in drifted if p["name"] not in
                  ("scale", "background")]
        second_exp = [dict(p, name="B." + p["name"]) for p in exp if p["name"] not in
                      ("scale", "background")]
        mix = [_p("mix.fraction", 0.4)]
        ch = [{"q": q}]
        got = _curve_of(exp + second + mix, ch, [dict(reps[0], stack="B")])[0]
        want = _curve_of(exp + second_exp + mix, ch, None)[0]
        assert np.allclose(got, want, rtol=1e-10, atol=0), "mixture"
        # a second sample that changes one thickness shares the drift
        s2 = copy.deepcopy(s)
        s2["layers"][s["n_cap"]]["d"] *= 1.1
        (_, _), exp2 = _models(s2, magnetic=False)
        first = s["n_cap"] + 1
        cell = [_p(f"S2.L{first}.thickness", s2["layers"][s["n_cap"]]["d"])]
        got2 = _curve_of(drifted + cell, [{"q": q, "stack": "S2"}], reps)[0]
        want2 = _curve_of(exp2, ch, None)[0]
        assert np.allclose(got2, want2, rtol=1e-10, atol=0), "sample"
