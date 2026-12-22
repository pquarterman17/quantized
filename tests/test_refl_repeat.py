"""Repeat blocks (superlattices) in the reflectivity model: ``calc/refl_repeat``,
``calc/refl_period`` and their wiring through ``calc/refl_graded`` and ``calc/refl_fit``.

Three kinds of evidence, none of which is the code agreeing with itself:
* refl1d's own ``Repeat`` layer, frozen by ``tools/freeze_refl_repeat_fixture.py``
  (``golden/refl_repeat_refl1d.json``), against the one-period-at-a-time engine and the whole
  model path, neutron, X-ray, absorbing, rough, two blocks, polarised and spin-flip;
* the same stack written out row by row with ties: curve, profile and a FITTED result must
  agree;
* physics: the superlattice Bragg peaks land where ``Q^2 = (2 pi m / L)^2 + 16 pi <rho>`` says.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from _refl_repeat_synth import A, B, block_model, noisy_curve, written_out
from quantized.calc.refl_fit import fit_reflectivity, model_curves
from quantized.calc.refl_graded import model_stack
from quantized.calc.refl_model import ReflParams
from quantized.calc.refl_period import expand_rows, parratt_blocks
from quantized.calc.reflectivity import parratt_refl

_DOC = json.loads((Path(__file__).parent / "golden" / "refl_repeat_refl1d.json")
                  .read_text(encoding="utf-8"))
_NAMES = list(_DOC["cases"])


def _case(name: str) -> dict[str, Any]:
    return _DOC["cases"][name]


def _model_of(c: dict[str, Any]) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """The fixture's stack as a parameter list plus repeats (what the API takes)."""
    rows = np.array(c["rows"])
    ps: list[dict[str, Any]] = []
    for i, (d, sld, isld, sig) in enumerate(rows):
        if 0 < i < len(rows) - 1:
            ps.append({"name": f"L{i}.thickness", "value": float(d)})
        ps += [{"name": f"L{i}.sld", "value": float(sld)}]
        if isld:
            ps.append({"name": f"L{i}.isld", "value": float(isld)})
        if i > 0:
            ps.append({"name": f"L{i}.roughness", "value": float(sig)})
        if c["msld"][i]:
            ps.append({"name": f"L{i}.msld", "value": c["msld"][i]})
            if c["mangle"][i]:
                ps.append({"name": f"L{i}.mangle", "value": c["mangle"][i]})
    ps += [{"name": "scale", "value": 1.0}, {"name": "background", "value": 0.0}]
    reps = []
    for k, (first, last, count, top) in enumerate(c["blocks"]):
        reps.append({"first": first, "last": last, "count": count})
        if top is not None:
            ps.append({"name": f"repeat{k + 1}.top_roughness", "value": top})
    return ps, reps


def _relerr(a: np.ndarray, b: np.ndarray, floor: float = 1e-10) -> float:
    m = b > floor
    return float(np.max(np.abs(a - b)[m] / b[m]))


@pytest.mark.parametrize("name", [n for n in _NAMES if _case(n)["probe"] != "pnr"])
def test_period_engine_matches_refl1d_repeat(name: str) -> None:
    c = _case(name)
    rows = np.array(c["rows"])
    rows[:, 2] *= -1  # the engine's absorption sign
    blocks = [(b[0], b[1], b[2], b[3]) for b in c["blocks"]]
    got = parratt_blocks(c["q"], rows, blocks)
    assert _relerr(got, np.array(c["refl1d"]["R"])) < 1e-6
    # and the plain recursion on the written-out stack, the golden engine
    assert_allclose(parratt_refl(c["q"], expand_rows(rows, blocks)), got, rtol=1e-9, atol=1e-14)


@pytest.mark.parametrize("name", [n for n in _NAMES if _case(n)["probe"] != "pnr"])
def test_model_path_matches_refl1d_repeat(name: str) -> None:
    c = _case(name)
    ps, reps = _model_of(c)
    got = model_curves(ps, c["q"], [None], repeats=reps)[0]
    assert _relerr(got, np.array(c["refl1d"]["R"])) < 1e-6


@pytest.mark.parametrize("name", ["magnetic_bilayer", "magnetic_afm", "magnetic_tilted"])
def test_polarised_model_path_matches_refl1d_repeat(name: str) -> None:
    c = _case(name)
    ps, reps = _model_of(c)
    spins = ["+", "-"] + (["+-", "-+"] if name == "magnetic_tilted" else [])
    got = model_curves(ps, c["q"], spins, repeats=reps)
    key = {"+": "++", "-": "--", "+-": "+-", "-+": "-+"}
    for s, g in zip(spins, got, strict=True):
        assert _relerr(g, np.array(c["refl1d"][key[s]])) < 1e-6, s


def test_every_fixture_case_is_tested() -> None:
    assert set(_NAMES) >= {"bilayer_x10", "bilayer_x50", "trilayer_x20", "cap_and_buffer",
                           "two_blocks", "rough", "top_roughness", "absorbing_xray",
                           "magnetic_bilayer", "magnetic_afm", "magnetic_tilted"}
    assert _DOC["refl1d_commit"]


# ── written out row by row, with ties ───────────────────────────────────────────────────


@pytest.mark.parametrize("cap", [False, True])
@pytest.mark.parametrize("top", [None, 7.0])
def test_block_equals_written_out_stack(cap: bool, top: float | None) -> None:
    ps, reps = block_model([A, B], 6, cap=cap, top=top)
    q = np.linspace(0.01, 0.3, 200)
    block = model_curves(ps, q.tolist(), [None], repeats=reps, resolution=0.02)[0]
    twin = model_curves(written_out(ps, reps), q.tolist(), [None], resolution=0.02)[0]
    assert_allclose(block, twin, rtol=1e-11, atol=1e-18)


def test_fitted_block_equals_fitted_written_out_stack() -> None:
    ps, reps = block_model([A, B], 5, free=True)
    q = np.linspace(0.01, 0.3, 160)
    truth = model_curves(ps, q.tolist(), [None], repeats=reps)[0]
    r, dr = noisy_curve(truth, 3)
    start = [{**p, "value": p["value"] * 1.04} if p["name"] == "L1.thickness" else p for p in ps]
    chan = [{"q": q, "r": r, "dr": dr}]
    one = fit_reflectivity(start, chan, repeats=reps)
    twin_params = written_out(start, reps)
    # the copies follow the first period: only L1/L2 fields vary, as in the block model
    two = fit_reflectivity(twin_params, chan)
    v1 = {p["name"]: p["value"] for p in one["parameters"]}
    v2 = {p["name"]: p["value"] for p in two["parameters"]}
    for name in ("L1.thickness", "L2.thickness", "L1.roughness", "L2.roughness"):
        assert v1[name] == pytest.approx(v2[name], rel=1e-5)
    assert one["chi2"] == pytest.approx(two["chi2"], rel=1e-6)
    assert_allclose(one["curves"][0]["model"], two["curves"][0]["model"], rtol=1e-6)
    # the profile: the same SLD at the same depth (the block's grid is finer, so interpolate)
    p1, p2 = one["sld_profiles"][0], two["sld_profiles"][0]
    z = np.linspace(max(p1["z"][0], p2["z"][0]), min(p1["z"][-1], p2["z"][-1]), 300)
    s1 = np.interp(z, p1["z"], p1["sld"])
    s2 = np.interp(z, p2["z"], p2["sld"])
    assert np.max(np.abs(s1 - s2)) < 2e-8  # grid-limited, against an SLD scale of 4e-6


def test_count_one_is_no_block() -> None:
    ps, _ = block_model([A, B], 1)
    q = np.linspace(0.01, 0.3, 80).tolist()
    plain = model_curves(ps, q, [None])[0]
    one = model_curves(ps, q, [None], repeats=[{"first": 1, "last": 2, "count": 1}])[0]
    assert np.array_equal(plain, one)


def test_no_repeats_changes_nothing_at_all() -> None:
    ps, _ = block_model([A, B], 3)
    q = np.linspace(0.01, 0.3, 80).tolist()
    plain = model_curves(ps, q, [None], resolution=0.03)[0]
    for empty in (None, []):
        assert np.array_equal(plain, model_curves(ps, q, [None], resolution=0.03,
                                                  repeats=empty)[0])


# ── ties, expressions, samples ──────────────────────────────────────────────────────────


def test_ties_and_expressions_inside_a_block() -> None:
    ps, reps = block_model([A, B], 8)
    ps = [{**p, "tie": "L1.thickness"} if p["name"] == "L2.thickness" else p for p in ps]
    ps = [{**p, "value": 0.0, "expr": "L1.roughness*2"} if p["name"] == "L2.roughness" else p
          for p in ps]
    ps = [{**p, "value": 30.0} if p["name"] == "L2.thickness" else p for p in ps]
    q = np.linspace(0.01, 0.3, 60).tolist()
    got = model_curves(ps, q, [None], repeats=reps)[0]
    explicit = [{**p, "value": 30.0} if p["name"] == "L2.thickness" else p
                for p in block_model([A, B], 8)[0]]
    explicit = [{**p, "value": 6.0} if p["name"] == "L2.roughness" else p for p in explicit]
    assert_allclose(got, model_curves(explicit, q, [None], repeats=reps)[0], rtol=1e-12)


def test_samples_share_the_block_and_differ_in_values() -> None:
    ps, reps = block_model([A, B], 4)
    ps.append({"name": "S2.L1.thickness", "value": 36.0})
    q = np.linspace(0.01, 0.3, 60)
    chans = [{"q": q, "r": np.ones_like(q), "stack": None},
             {"q": q, "r": np.ones_like(q), "stack": "S2"}]
    stack = model_stack(ps, chans, None, reps)
    params = ReflParams(ps)
    v = params.full(np.zeros(0))
    rows1 = stack.for_sample("S1").build(params, v, 0)
    rows2 = stack.for_sample("S2").build(params, v, 0)
    assert rows1.shape == rows2.shape == (2 * 4 + 2, 4)
    assert rows1[1, 0] == 30.0 and rows2[1, 0] == 36.0 and rows2[7, 0] == 36.0


def test_graded_layer_inside_a_block() -> None:
    ps, reps = block_model([A, B], 3)
    graded = [{"layer": 1, "slices": 5}]
    ps = [p for p in ps if p["name"] != "L1.sld"]
    ps += [{"name": "L1.knot0.sld", "value": 3e-6}, {"name": "L1.knot1.sld", "value": 5e-6}]
    stack = model_stack(ps, [{"q": [0.1, 0.2], "r": [1, 1]}], graded, reps)
    params = ReflParams(ps)
    v = params.full(np.zeros(0))
    rows = stack.build(params, v, 0)
    assert rows.shape[0] == 1 + 3 * (5 + 1) + 1 == stack.n_rows
    rows_c, blocks = stack.compact(params, v, 0)
    assert blocks == [(1, 6, 3, None)] and rows_c.shape[0] == 1 + 6 + 1


# ── refusals ────────────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(("reps", "words"), [
    ([{"first": 0, "last": 1, "count": 3}], "not film layers"),
    ([{"first": 1, "last": 3, "count": 3}], "not film layers"),
    ([{"first": 2, "last": 1, "count": 3}], "not film layers"),
    ([{"first": 1, "last": 2, "count": 0}], "count must be"),
    ([{"first": 1, "last": 2, "count": 100000}], "count must be"),
    ([{"first": 1, "last": 2, "count": 1.5}], "whole number"),
    ([{"first": 1, "last": 2, "count": 3}, {"first": 2, "last": 2, "count": 3}], "overlap"),
    ([{"first": 1, "last": 2, "count": 3, "stack": "B"}], "needs a mixture"),
])
def test_bad_blocks_are_refused_in_plain_words(reps: list[dict[str, Any]], words: str) -> None:
    ps, _ = block_model([A, B], 3)
    with pytest.raises(ValueError, match=words):
        model_stack(ps, [{"q": [0.1, 0.2], "r": [1, 1]}], None, reps)


def test_top_roughness_without_a_block_or_negative_is_refused() -> None:
    ps, reps = block_model([A, B], 3, top=2.0)
    with pytest.raises(ValueError, match="no repeat block 1"):
        model_stack(ps, [{"q": [0.1, 0.2], "r": [1, 1]}], None, [])
    neg = [{**p, "value": -1.0} if p["name"] == "repeat1.top_roughness" else p for p in ps]
    with pytest.raises(ValueError, match="non-negative"):
        model_stack(neg, [{"q": [0.1, 0.2], "r": [1, 1]}], None, reps)


# ── physics: where the superlattice Bragg peaks are ─────────────────────────────────────


def test_bragg_peaks_sit_where_refraction_puts_them() -> None:
    period = (60.0, 45.0)  # A
    rho = (5e-6, 1e-6)
    ps, reps = block_model([(period[0], rho[0], 0.0, 2.0), (period[1], rho[1], 0.0, 2.0)], 20)
    lam = sum(period)
    mean = (rho[0] * period[0] + rho[1] * period[1]) / lam
    q = np.linspace(0.02, 0.2, 6000)
    r = model_curves(ps, q.tolist(), [None], repeats=reps)[0]
    expects = []
    for m in (1, 2):
        expect = np.sqrt((2 * np.pi * m / lam) ** 2 + 16 * np.pi * mean)
        win = (q > expect - 0.1 * expect) & (q < expect + 0.1 * expect)
        found = q[win][np.argmax(r[win])]
        assert found == pytest.approx(expect, rel=0.01), (m, found, expect)
        expects.append(expect)
    # the refraction shift is real here: the plain 2 pi m / L would miss the first peak
    assert abs(2 * np.pi / lam - expects[0]) / expects[0] > 0.02
