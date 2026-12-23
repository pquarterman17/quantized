"""A model without one of its parts (``calc.refl_remove``)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_moment_build import film
from _refl_repeat_synth import block_model
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_remove import (
    Refused,
    with_zero,
    without_dead_layers,
    without_domain,
    without_gradient,
    without_layer,
    without_own_value,
)


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _chans(spins: tuple[str | None, ...] = (None,), n: int = 40) -> list[dict[str, Any]]:
    q = np.linspace(0.01, 0.25, n).tolist()
    return [{"q": q, "r": [1.0] * n, "dr": [1.0] * n, "spin": s} for s in spins]


def _curve(params: list[dict[str, Any]], chans: list[dict[str, Any]], **kw: Any
           ) -> np.ndarray[Any, Any]:
    ev = evaluate_reflectivity([{**p, "vary": False} for p in params], chans, **kw)
    return np.array([c["model"] for c in ev["curves"]])


def _stack() -> list[dict[str, Any]]:
    return [_p("L0.sld", 0.0), _p("L1.thickness", 100.0, vary=True, min=50.0, max=150.0),
            _p("L1.sld", 4e-6, vary=True, min=2e-6, max=6e-6),
            _p("L1.roughness", 4.0, vary=True, min=0.0, max=10.0),
            _p("L2.thickness", 30.0, vary=True, min=0.0, max=60.0),
            _p("L2.sld", 4e-6, vary=True, min=0.0, max=9e-6),
            _p("L2.roughness", 0.0, vary=True, min=0.0, max=10.0),
            _p("L3.thickness", 80.0, vary=True, min=40.0, max=120.0),
            _p("L3.sld", 6e-6), _p("L3.roughness", 5.0),
            _p("L4.sld", 2.07e-6), _p("L4.roughness", 3.0)]


def test_a_layer_that_changes_nothing_comes_out_as_the_same_curve() -> None:
    """Layer 2 has layer 1's SLD and no roughness: it is more of layer 1. Without it, with its
    thickness given to the upper neighbour, the curve is the same to rounding: the renumbering,
    the roughness rule and the thickness start all at once."""
    red = without_layer(_stack(), _chans(), None, None, 2)
    label, start = red.starts[0]
    assert "upper" in label and len(red.starts) == 2
    np.testing.assert_allclose(_curve(start, _chans()), _curve(_stack(), _chans()), rtol=1e-10)
    names = {p["name"] for p in start}
    assert "L2.thickness" in names and "L4.sld" not in names and "L4.roughness" not in names
    assert next(p for p in start if p["name"] == "L2.roughness")["value"] == 5.0  # the lower's
    assert red.n_free_removed == 3 and "L2.sld" in red.removed
    lower = red.starts[1][1]
    assert next(p for p in lower if p["name"] == "L2.thickness")["value"] == 110.0


def test_ties_and_expressions_are_renumbered_or_refused_in_a_sentence() -> None:
    p = _stack() + [_p("L3.isld", 1e-8, tie="L1.sld"), _p("L1.isld", 0.0, expr="L3.thickness * 0")]
    red = without_layer(p, _chans(), None, None, 2)
    got = {q["name"]: q for q in red.parameters}
    assert got["L2.isld"]["tie"] == "L1.sld" and got["L1.isld"]["expr"] == "L2.thickness * 0"
    with pytest.raises(Refused, match="tied to L2.sld, which goes with layer 2"):
        without_layer(p + [_p("L1.msld", 0.0, tie="L2.sld")], _chans(), None, None, 2)
    with pytest.raises(Refused, match="computed from L2.thickness"):
        without_layer(p + [_p("L3.dead_above", 0.0, expr="L2.thickness")], _chans(), None, None, 2)
    with pytest.raises(Refused, match="not a film layer"):
        without_layer(_stack(), _chans(), None, None, 4)


def test_a_layer_inside_a_repeat_block_goes_from_every_period() -> None:
    p, rep = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 4e-6, 0.0, 0.0)], 12, cap=True, free=True)
    chans = _chans(n=60)
    red = without_layer(p, chans, None, rep, 3)
    assert red.repeats == [{"first": 2, "last": 2, "count": 12}]
    assert any("every one of the 12 periods" in n for n in red.notes)
    # layer 3 repeats layer 2's SLD with no roughness: the block without it, the thickness on
    # the upper neighbour, is the block with the longer layer 2
    ref, _ = block_model([(45.0, 4e-6, 0.0, 3.0)], 12, cap=True, free=True)
    np.testing.assert_allclose(_curve(red.starts[0][1], chans, repeats=red.repeats),
                               _curve(ref, chans, repeats=[{"first": 2, "last": 2, "count": 12}]),
                               rtol=1e-9)
    one, rep1 = block_model([(30.0, 4e-6, 0.0, 3.0)], 5, top=2.0, free=True)
    gone = without_layer(one, chans, None, rep1, 1)
    assert gone.repeats is None and not any("repeat1" in q["name"] for q in gone.parameters)


def test_a_mirror_second_stack_loses_the_layer_too() -> None:
    first = film(3)
    p = first + moment_domain(first, share=0.3, scale=0.8, angle=40.0)
    red = without_layer(p, _chans((" +".strip(), "-")), None, None, 2)
    names = {q["name"] for q in red.parameters}
    assert "B.L2.sld" in names and "B.L4.sld" not in names and "B.L3.msld" not in names
    assert next(q for q in red.parameters if q["name"] == "B.L2.sld")["tie"] == "L2.sld"
    ev = evaluate_reflectivity([{**q, "vary": False} for q in red.parameters],
                               [{**c, "spin": s} for c in _chans() for s in ("+", "-")])
    assert len(ev["curves"]) == 2


def test_the_other_parts() -> None:
    p = _stack() + [_p("L1.msld", 1e-6, vary=True, min=0.0, max=3e-6),
                    _p("L1.dead_above", 10.0, vary=True, min=0.0, max=30.0),
                    _p("S2.L1.msld", 1e-6, vary=True, min=0.0, max=3e-6)]
    chans = _chans(("+", "-")) + [{**c, "stack": "S2"} for c in _chans(("+", "-"))]
    dead = without_dead_layers(p, chans, None, None, 1)
    assert dead.removed == ["L1.dead_above"] and dead.n_free_removed == 1
    own = without_own_value(p, chans, None, None, "S2.L1.msld")
    assert "S2.L1.msld" not in {q["name"] for q in own.parameters}
    zero = with_zero(p, chans, None, None, "L1.msld")
    assert next(q for q in zero.parameters if q["name"] == "L1.msld")["vary"] is False
    with pytest.raises(Refused):
        without_domain(p, chans, None, None)
    with pytest.raises(Refused):
        without_dead_layers(_stack(), chans, None, None, 1)
    g = [_p("L0.sld", 0.0), _p("L1.thickness", 100.0, vary=True, min=50.0, max=150.0),
         _p("L1.roughness", 3.0), _p("L1.knot0.sld", 2e-6, vary=True, min=1e-6, max=5e-6),
         _p("L1.knot1.sld", 4e-6, vary=True, min=1e-6, max=5e-6), _p("L2.sld", 2.07e-6),
         _p("L2.roughness", 3.0)]
    gr = without_gradient(g, _chans(), [{"layer": 1, "slices": 8}], None, 1)
    assert gr.graded is None and {q["name"] for q in gr.parameters} >= {"L1.sld"}
    assert gr.n_free_removed == 1  # two knots become one SLD
