"""Spin-flip channels with a mixture of two magnetic domains, repeat blocks and graded layers.

The oracle is refl1d (``golden/refl_flip_mix_refl1d.json``, frozen by
``tools/freeze_refl_flip_mix_fixture.py`` through ``MixedExperiment``); the invariants are
the symmetries the model must keep: a share of 0 or 1 is one stack, the stacks swap with
``1 - share``, a stack and its mirror image are the same, a graded layer of constant knots
is a slab.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_flip_mix_build import model
from quantized.calc.refl_fit import model_curves
from quantized.calc.refl_graded import model_stack

_DOC = json.loads((Path(__file__).parent / "golden" / "refl_flip_mix_refl1d.json")
                  .read_text(encoding="utf-8"))
CASES = _DOC["cases"]
SPINS = ["+", "+-", "-+", "-"]  # ++ +- -+ --
Q = np.linspace(0.008, 0.2, 60)
# refl1d adds 1e-10 (x 1e-6 A^-2) of absorption to every layer: R moves by ~1e-9 at an edge.
_RTOL, _R_FLOOR, _ATOL = 1e-6, 1e-10, 1e-8


def _curves(params: list[dict[str, Any]], q: Any = Q, **kw: Any) -> np.ndarray:
    return np.array(model_curves(params, list(q), SPINS, **kw))


@pytest.mark.parametrize("name", list(CASES))
def test_agrees_with_refl1d(name: str) -> None:
    case = CASES[name]
    params, graded, repeats = model(case)
    got = _curves(params, case["q"], graded=graded, repeats=repeats)
    ref = np.array(case["refl1d"])
    big = ref > _R_FLOOR
    np.testing.assert_allclose(got[big], ref[big], rtol=_RTOL, atol=0)
    np.testing.assert_allclose(got[~big], ref[~big], atol=_ATOL)
    assert big.sum() > 100  # a case that is all floor proves nothing
    assert ref[1].max() > 1e-6  # a real spin-flip signal, not noise


def test_the_cases_carry_the_commit_they_were_frozen_against() -> None:
    assert len(_DOC["refl1d_commit"]) == 40


def _two(angle_a: float, angle_b: float, f: float, *, same_layers: bool = True
         ) -> list[dict[str, Any]]:
    def one(pre: str, ang: float, t: float) -> list[dict[str, Any]]:
        return [{"name": pre + n, "value": v} for n, v in (
            ("L0.sld", 0.0), ("L1.thickness", t), ("L1.sld", 4e-6), ("L1.roughness", 4.0),
            ("L1.msld", 1.5e-6), ("L1.mangle", ang), ("L2.sld", 2.07e-6),
            ("L2.roughness", 3.0))]
    return (one("", angle_a, 300.0) + one("B.", angle_b, 300.0 if same_layers else 220.0)
            + [{"name": "mix.fraction", "value": f}])


def _single(angle: float) -> list[dict[str, Any]]:
    return [p for p in _two(angle, 0.0, 0.0) if not p["name"].startswith(("B.", "mix"))]


def test_share_zero_and_one_are_one_stack_bit_for_bit() -> None:
    alone = _curves(_single(35.0))
    assert np.array_equal(_curves(_two(35.0, 120.0, 0.0)), alone)
    assert np.array_equal(_curves(_two(120.0, 35.0, 1.0)), alone)


def test_swapping_the_stacks_and_the_share_changes_nothing() -> None:
    a = _curves(_two(35.0, 120.0, 0.3, same_layers=False))
    swapped = [{**p, "value": p["value"]} for p in _two(120.0, 35.0, 0.7, same_layers=False)]
    # different layers: build the swap by hand (stack 2 thickness 220 becomes stack 1's)
    by = {p["name"]: p["value"] for p in swapped}
    by["L1.thickness"], by["B.L1.thickness"] = 220.0, 300.0
    b = _curves([{"name": n, "value": v} for n, v in by.items()])
    np.testing.assert_allclose(b, a, rtol=1e-12, atol=1e-18)


def test_plus_and_minus_angle_domains_are_one_stack() -> None:
    """In-plane magnetisation: a stack and its mirror image give the same four intensities, so
    a mixture of +angle and -angle domains of the same layers is one stack at that angle."""
    one = _curves(_single(35.0))
    np.testing.assert_allclose(_curves(_two(35.0, -35.0, 0.4)), one, rtol=1e-9, atol=1e-18)
    assert np.abs(_curves(_two(35.0, 145.0, 0.4)) - one).max() > 1e-6  # 145 is a different stack


def test_graded_layer_of_constant_knots_is_a_slab() -> None:
    slab = [{"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 240.0},
            {"name": "L1.sld", "value": 4.5e-6}, {"name": "L1.roughness", "value": 4.0},
            {"name": "L1.msld", "value": 1.6e-6}, {"name": "L1.mangle", "value": 50.0},
            {"name": "L2.sld", "value": 2.07e-6}]
    graded = [p for p in slab if p["name"] != "L1.sld"] + [
        {"name": "L1.knot0.sld", "value": 4.5e-6}, {"name": "L1.knot1.sld", "value": 4.5e-6}]
    ref = _curves(slab)
    for n in (1, 7, 40):
        got = _curves(graded, graded=[{"layer": 1, "slices": n, "method": "linear"}])
        np.testing.assert_allclose(got, ref, rtol=1e-8, atol=1e-16)


def test_every_slab_of_a_graded_layer_carries_its_magnetisation() -> None:
    params, graded, _ = model(CASES["graded_tilted"])
    stack = model_stack(params, [{"q": [0.02], "r": [1.0], "spin": "+-"}], graded)
    from quantized.calc.refl_model import ReflParams
    p = ReflParams(params)
    rows, msld, angle = stack.build_magnetic(p, p.full(np.zeros(0)))
    assert rows.shape[0] == 2 + 12 and (msld[1:-1] == 1.6e-6).all() and (angle[1:-1] == 50.0).all()
    assert msld[0] == msld[-1] == 0.0


def test_a_flip_channel_with_two_stacks_and_no_magnetic_layer_is_refused() -> None:
    p = [q for q in _two(0.0, 0.0, 0.3) if not q["name"].endswith(("msld", "mangle"))]
    with pytest.raises(ValueError, match="needs a magnetic layer"):
        model_stack(p, [{"q": [0.02], "r": [1.0], "spin": "+-"}])


def test_two_free_stacks_with_several_data_sets_are_taken() -> None:
    """Two free stacks with several data sets used to be refused (only a second domain tied to
    its first-stack twin was allowed); they are taken since the second stack may have a cell
    of its own per data set (tests/test_refl_mixture_sets.py)."""
    p = _two(30.0, 60.0, 0.3) + [{"name": "S2.L1.thickness", "value": 280.0}]
    stack = model_stack(p, [{"q": [0.02], "r": [1.0], "spin": "+-"},
                            {"q": [0.02], "r": [1.0], "spin": "+-", "stack": "S2"}])
    assert stack.mixture is not None and stack.samples() == ["S1", "S2"]
