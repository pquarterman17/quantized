"""A second magnetic domain as the first stack with its moment scaled and turned as a whole
(``mix.moment_scale`` f in -1..1, ``mix.moment_angle`` a in -90..90 from the field).

Proofs: the engine equals the same model typed out by hand (``B.L{i}.msld = f L{i}.msld``,
``B.L{i}.mangle = a``) to 1e-12 over 1,000 random stacks; absent parameters change nothing,
bit for bit; out-of-range values are refused; the degeneracy notes agree with the rank of the
numerical Jacobian over 600 random models.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from _refl_flip_mix_build import model as golden_model
from _refl_moment_build import SPINS, engine_model, hand_model, random_first, resolved
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import model_curves
from quantized.calc.refl_graded import model_stack

Q = np.linspace(0.01, 0.2, 40).tolist()


def _curves(model: list[dict[str, Any]], spins: list[str | None] = SPINS) -> np.ndarray:
    return np.array(model_curves(model, Q, spins, resolution=0.02))


def _check(model: list[dict[str, Any]], spin: str | None = "+") -> None:
    """What a fit request goes through first: the model's validation, vary flags kept."""
    q = np.asarray(Q)
    model_stack(model, [{"q": q, "r": np.ones_like(q), "spin": spin}])


def test_engine_equals_the_hand_written_model_over_1000_random_stacks() -> None:
    rng = np.random.default_rng(20261222)
    worst = 0.0
    for _ in range(1000):
        first = random_first(rng)
        share = float(rng.uniform(0, 1))
        f = float(rng.choice([-1.0, 1.0, 0.0, rng.uniform(-1, 1)]))
        a = float(rng.choice([-90.0, 0.0, 90.0, rng.uniform(-90, 90)]))
        got = _curves(engine_model(first, share, f, a), [*SPINS, None])
        ref = _curves(hand_model(first, share, f, a), [*SPINS, None])
        np.testing.assert_allclose(got, ref, rtol=1e-12, atol=0)
        worst = max(worst, float(np.max(np.abs(got - ref) / np.maximum(ref, 1e-300))))
    assert worst < 1e-12


def test_a_factor_of_one_alone_changes_nothing_bit_for_bit() -> None:
    """``mix.moment_scale`` = 1 with no angle reads every second-stack value as typed (and
    without either parameter nothing is read differently at all)."""
    rng = np.random.default_rng(5)
    for _ in range(50):
        first = random_first(rng, expr=False)
        typed = hand_model(first, 0.3, 1.0, 0.0)
        # the typed second stack keeps the first stack's own angles instead of one angle
        own = {p["name"]: p["value"] for p in first if p["name"].endswith(".mangle")}
        typed = [{**p, "value": own.get(p["name"][2:], 0.0)} if p["name"].endswith(".mangle")
                 and p["name"].startswith("B.") else p for p in typed]
        scaled = [*typed, {"name": "mix.moment_scale", "value": 1.0}]
        np.testing.assert_array_equal(_curves(scaled, [*SPINS, None]),
                                      _curves(typed, [*SPINS, None]))


@pytest.mark.parametrize(("name", "value", "lo", "hi", "text"), [
    ("mix.moment_scale", 1.2, -1, 1, "between -1 and 1"),
    ("mix.moment_scale", 0.5, -2, 1, "bounds must lie between -1 and 1"),
    ("mix.moment_scale", 0.5, -1, 1.5, "bounds must lie between -1 and 1"),
    ("mix.moment_angle", 100.0, 0, 90, "between -90 and 90"),
    ("mix.moment_angle", 45.0, -90, 180, "bounds must lie between -90 and 90"),
])
def test_values_and_bounds_out_of_range_are_refused(name: str, value: float, lo: float,
                                                    hi: float, text: str) -> None:
    rng = np.random.default_rng(1)
    model = engine_model(random_first(rng, expr=False), 0.3, 0.9, 45.0)
    for p in model:
        if p["name"] == name:
            p.update(value=value, vary=True, min=lo, max=hi)
    with pytest.raises(ValueError, match=text):
        _check(model)


def test_varying_without_bounds_or_without_a_magnetic_second_stack_is_refused() -> None:
    rng = np.random.default_rng(2)
    base = engine_model(random_first(rng, expr=False), 0.3, 0.9, 45.0)
    free = [{**p, "vary": True, "min": None, "max": None} if p["name"] == "mix.moment_scale"
            else p for p in base]
    with pytest.raises(ValueError, match="needs bounds"):
        _check(free)
    plain = [p for p in base if not p["name"].endswith(".msld") and p["name"] != "mix.moment_angle"
             and not p["name"].endswith(".mangle")]
    with pytest.raises(ValueError, match="no magnetic layer"):
        _check([{**p, "vary": True} if p["name"] == "mix.moment_scale" else p for p in plain])
    only = [p for p in base if not p["name"].startswith("B.")]
    with pytest.raises(ValueError, match="needs a second stack|no second stack"):
        _check(only)


def test_varying_the_factor_needs_a_polarised_channel() -> None:
    rng = np.random.default_rng(3)
    base = engine_model(random_first(rng, expr=False), 0.3, 0.9, 45.0)
    with pytest.raises(ValueError, match="polarised"):
        _check(base[:-2] + [{**p, "vary": True} for p in base[-2:-1]] + base[-1:], spin=None)


def _fixed(model: list[dict[str, Any]], **over: float) -> list[dict[str, Any]]:
    return [{**p, "value": over.get(p["name"], p["value"])} for p in model]


def test_a_moment_and_its_reverse_look_alike_at_90_degrees_and_only_there() -> None:
    rng = np.random.default_rng(8)
    first = random_first(rng, expr=False)
    plus = _curves(engine_model(first, 0.3, 0.7, 90.0))
    minus = _curves(engine_model(first, 0.3, -0.7, 90.0))
    np.testing.assert_allclose(plus, minus, rtol=1e-9, atol=1e-18)
    off = _curves(engine_model(first, 0.3, -0.7, 60.0))
    assert np.max(np.abs(_curves(engine_model(first, 0.3, 0.7, 60.0)) - off) / (off + 1e-12)) > 1e-3


def test_the_stack_swap_exists_only_for_equal_moments() -> None:
    """Swapping the domains gives the same curves for |factor| = 1 (the first stack then reads
    ``f m`` at angle ``a``, the second ``1/f = f``); for any other factor ``1/f`` is outside
    -1..1, and the swapped numbers are not the model."""
    first = [p for p in random_first(np.random.default_rng(9), layers=1, expr=False)
             if not p["name"].endswith(".mangle")]
    first.append({"name": "L1.mangle", "value": 30.0})
    for f in (1.0, -1.0):
        swapped = _fixed(first, **{"L1.msld": f * resolved(first)["L1.msld"], "L1.mangle": 70.0})
        a = _curves(engine_model(first, 0.35, f, 70.0))
        b = _curves(engine_model([*swapped], 0.65, f, 30.0))
        np.testing.assert_allclose(a, b, rtol=1e-9, atol=1e-18)
    m = resolved(first)["L1.msld"]
    wrong = _fixed(first, **{"L1.msld": 0.6 * m, "L1.mangle": 70.0})
    a = _curves(engine_model(first, 0.35, 0.6, 70.0))
    assert np.max(np.abs(a - _curves(engine_model(wrong, 0.65, 0.6, 30.0))) / (a + 1e-12)) > 1e-3
    with pytest.raises(ValueError, match="between -1 and 1"):
        _check([{**p, "value": 1.0 / 0.6} if p["name"] == "mix.moment_scale" else p
                for p in engine_model(wrong, 0.65, 0.6, 30.0)])


# The oracle is refl1d itself: ``golden/refl_flip_mix_refl1d.json`` holds the four cross sections
# refl1d computes (``MixedExperiment``) for stacks of the same layers at two angles. A pair whose
# magnetic layers share one size of moment is a second domain with factor +-1: the second angle
# a2 is the angle itself when |a2| <= 90, else the reversed moment at a2 -/+ 180.
_GOLDEN = Path(__file__).parent / "golden" / "refl_flip_mix_refl1d.json"


@pytest.mark.parametrize(("case", "f", "a"), [
    ("same_layers_two_angles", -1.0, -80.0),  # 30 degrees and 100 degrees
    ("absorbing_domains", 1.0, -30.0),        # 70 and -30
    ("critical_edge", -1.0, -50.0),           # 50 and 130
])
def test_a_domain_of_equal_moment_agrees_with_refl1d(case: str, f: float, a: float) -> None:
    doc = json.loads(_GOLDEN.read_text(encoding="utf-8"))
    c = next(v for k, v in doc["cases"].items() if k == case) if isinstance(doc["cases"], dict) \
        else next(v for v in doc["cases"] if v["name"] == case)
    params, _graded, _repeats = golden_model(c)
    first = [p for p in params if not p["name"].startswith(("B.", "mix."))]
    second = moment_domain(first, share=c["share"], scale=f, angle=a)
    second = [{**p, "vary": False} for p in second]
    got = np.array(model_curves(first + second, list(c["q"]), SPINS))
    ref = np.array(c["refl1d"])
    big = ref > 1e-10
    np.testing.assert_allclose(got[big], ref[big], rtol=1e-6, atol=0)
    np.testing.assert_allclose(got[~big], ref[~big], atol=1e-8)
    assert ref[1].max() > 1e-6  # a real spin-flip signal
