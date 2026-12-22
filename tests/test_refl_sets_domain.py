"""A second domain with several data sets: each data set's share, factor and angle (``S2.mix.*``,
a missing one following the first set), on its own film (``S2.L1.msld``).

Proof: over 300 random films, every data set's curves equal the single-data-set request typed
out by hand with that data set's resolved values (``hand_model``), to 1e-12, for all four cross
sections and a scalar one, through the scalar and the matrix engine; the profiles and the
fit's output follow; a free second stack with several data sets stays refused.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_moment_build import SPINS, hand_model, random_first, resolved
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

Q = np.linspace(0.01, 0.2, 40)


def _chan(spin: str | None, stack: str | None) -> dict[str, Any]:
    return {"q": Q.tolist(), "r": np.ones(Q.size).tolist(), "dr": np.ones(Q.size).tolist(),
            "spin": spin, "stack": stack, "resolution": 0.02, "label": f"{stack or 'S1'} {spin}"}


def _channels(n_sets: int, spins: list[str | None]) -> list[dict[str, Any]]:
    return [_chan(s, None if k == 1 else f"S{k}") for k in range(1, n_sets + 1) for s in spins]


def _random_model(rng: np.random.Generator, n_sets: int) -> tuple[
        list[dict[str, Any]], list[list[dict[str, Any]]], list[tuple[float, float, float]]]:
    """``(request parameters, per-set hand-written parameters, per-set (share, f, a))``."""
    first = random_first(rng, expr=False)
    base = resolved(first)
    share, f, a = float(rng.uniform(0.05, 0.9)), float(rng.uniform(-1, 1)), float(
        rng.uniform(-90, 90))
    params = first + moment_domain(first, share=share, scale=f, angle=a)
    for p in params:
        if p["name"] == "mix.fraction":
            p["max"] = 1.0
    cells = [n for n in base if n.split(".")[1] in ("msld", "sld", "thickness", "roughness")
             and not n.startswith("L0") and ".thickness" not in n[-10:] or n.endswith("msld")]
    typed, mixes = [], [(share, f, a)]
    for k in range(2, n_sets + 1):
        over = {n: base[n] * float(rng.uniform(0.6, 1.4)) for n in cells if rng.random() < 0.4}
        own = {}
        for key, value in (("mix.fraction", float(rng.uniform(0.05, 0.9))),
                           ("mix.moment_scale", float(rng.uniform(-1, 1))),
                           ("mix.moment_angle", float(rng.uniform(-90, 90)))):
            if rng.random() < 0.6:
                own[key] = value
        params += [{"name": f"S{k}.{n}", "value": v} for n, v in over.items()]
        params += [{"name": f"S{k}.{n}", "value": v} for n, v in own.items()]
        vals = {**base, **over}
        mixes.append((own.get("mix.fraction", share), own.get("mix.moment_scale", f),
                      own.get("mix.moment_angle", a)))
        typed.append([{"name": n, "value": v} for n, v in vals.items()])
    return params, [[{"name": n, "value": v} for n, v in base.items()], *typed], mixes


def _single(model: list[dict[str, Any]], mix: tuple[float, float, float], spins: list[str | None]
            ) -> np.ndarray:
    names = {p["name"] for p in model}
    first = [p for p in model if p["name"].split(".")[1] != "mangle" or p["name"] in names]
    # the first stack's own angles stay what they were; hand_model adds the second stack's
    typed = hand_model(first, *mix)
    out = evaluate_reflectivity(typed, [_chan(s, None) for s in spins])
    return np.array([c["model"] for c in out["curves"]])


def test_every_data_set_equals_its_hand_written_single_set_request_over_300_films() -> None:
    rng = np.random.default_rng(20261223)
    spins: list[str | None] = [*SPINS, None]
    worst = 0.0
    for _ in range(300):
        n_sets = int(rng.integers(2, 5))
        params, singles, mixes = _random_model(rng, n_sets)
        out = evaluate_reflectivity(params, _channels(n_sets, spins))
        got = np.array([c["model"] for c in out["curves"]]).reshape(n_sets, len(spins), Q.size)
        for k in range(n_sets):
            ref = _single(singles[k], mixes[k], spins)
            np.testing.assert_allclose(got[k], ref, rtol=1e-12, atol=0)
            worst = max(worst, float(np.max(np.abs(got[k] - ref) / np.maximum(ref, 1e-300))))
    assert worst < 1e-12


def test_a_data_set_that_gives_nothing_of_its_own_is_the_first_one() -> None:
    rng = np.random.default_rng(3)
    first = random_first(rng, expr=False)
    params = first + moment_domain(first, share=0.3, scale=0.7, angle=40.0)
    out = evaluate_reflectivity(params, _channels(2, SPINS))
    c = out["curves"]
    for a, b in zip(c[:4], c[4:], strict=True):
        assert a["model"] == b["model"]
    assert [x["set"] for x in c] == ["S1"] * 4 + ["S2"] * 4


def test_profiles_and_the_fit_report_each_data_sets_own_domain() -> None:
    rng = np.random.default_rng(11)
    first = random_first(rng, expr=False, layers=2)
    params = first + [{**p, "vary": False} for p in moment_domain(
        first, share=0.3, scale=0.7, angle=40.0)]
    params += [{"name": "S2.mix.fraction", "value": 0.6}, {"name": "S2.mix.moment_scale",
                                                            "value": -0.5}]
    out = evaluate_reflectivity(params, _channels(2, ["+", "-"]))
    shares = {(p["set"], p["stack"]) for p in out["sld_profiles"]}
    assert shares == {("S1", "stack 1 · 70.0 %"), ("S1", "stack 2 · 30.0 %"),
                      ("S2", "stack 1 · 40.0 %"), ("S2", "stack 2 · 60.0 %")}
    assert {p["set"] for p in out["magnetic_profiles"]} == {"S1", "S2"}
    free = [{**p, "vary": True, "min": 0.0, "max": 1.0} if p["name"] == "S2.mix.fraction" else p
            for p in params]
    fit = fit_reflectivity(free, _channels(2, ["+", "-"]), max_nfev=3)
    row = next(p for p in fit["parameters"] if p["name"] == "S2.mix.fraction")
    assert row["vary"] and fit["mixture"]["fraction"] == 0.3
    assert fit["mixture"]["by_set"]["S2"]["fraction"] == pytest.approx(row["value"])
    assert fit["mixture"]["by_set"]["S2"]["moment_scale"] == -0.5


def test_a_free_second_stack_with_several_data_sets_is_taken() -> None:
    """Was refused ("a mixture of two stacks with several data sets must be one film's second
    domain"): the engine now takes a second stack of its own values with several data sets
    (calc.refl_mixture, tests/test_refl_mixture_sets.py), so this model evaluates, every data
    set reading the same second stack."""
    rng = np.random.default_rng(4)
    first = random_first(rng, expr=False, layers=1)
    free_b = [{**p, "name": "B." + p["name"]} for p in first if ".mangle" not in p["name"]]
    params = [*first, *free_b, {"name": "mix.fraction", "value": 0.3}]
    out = evaluate_reflectivity(params, _channels(2, ["+", "-"]))
    assert len(out["curves"]) == 4
    for a, b in zip(out["curves"][:2], out["curves"][2:], strict=True):
        np.testing.assert_allclose(a["model"], b["model"], rtol=1e-12)


@pytest.mark.parametrize(("extra", "text"), [
    ({"name": "S3.mix.fraction", "value": 0.2}, "no data set is assigned"),
    ({"name": "S1.mix.fraction", "value": 0.2}, "S2 to S8"),
    ({"name": "S2.mix.fraction", "value": 1.5}, "between 0 and 1"),
    ({"name": "S2.mix.moment_scale", "value": 1.5}, "between -1 and 1"),
])
def test_a_data_sets_own_values_are_checked_like_the_first_ones(extra: dict[str, Any],
                                                               text: str) -> None:
    rng = np.random.default_rng(6)
    first = random_first(rng, expr=False, layers=1)
    params = first + moment_domain(first, share=0.3, scale=0.7, angle=40.0) + [extra]
    with pytest.raises(ValueError, match=text):
        evaluate_reflectivity(params, _channels(2, ["+", "-"]))


def test_a_data_sets_own_share_without_any_second_stack_is_refused() -> None:
    rng = np.random.default_rng(7)
    first = random_first(rng, expr=False, layers=1)
    with pytest.raises(ValueError, match="second stack"):
        evaluate_reflectivity(first + [{"name": "S2.mix.fraction", "value": 0.2}],
                              _channels(2, ["+", "-"]))


def test_collinear_data_sets_equal_an_independent_parratt_calculation() -> None:
    """Two fields of one film, each with a reversed second domain: the intensity of a cross
    section is ``(1 - s) R(msld) + s R(f msld)``, computed here by a Parratt recursion written
    in the test (no engine of the app)."""
    from _refl_sets_synth import parratt

    rows = [[0, 0, 0, 0], [250.0, 3.0e-6, 1e-7, 6.0], [0, 2.07e-6, 0, 3.0]]
    msld = {1: 1.4e-6, 2: 0.7e-6}
    shares = {1: 0.3, 2: 0.55}
    factor = {1: -0.5, 2: 0.9}
    params: list[dict[str, Any]] = [
        {"name": "L0.sld", "value": 0.0}, {"name": "L1.thickness", "value": 250.0},
        {"name": "L1.sld", "value": 3.0e-6}, {"name": "L1.isld", "value": 1e-7},
        {"name": "L1.roughness", "value": 6.0}, {"name": "L1.msld", "value": msld[1]},
        {"name": "L2.sld", "value": 2.07e-6}, {"name": "L2.roughness", "value": 3.0},
        {"name": "S2.L1.msld", "value": msld[2]},
        {"name": "B.L0.sld", "value": 0.0, "tie": "L0.sld"},
        {"name": "B.L1.thickness", "value": 250.0, "tie": "L1.thickness"},
        {"name": "B.L1.sld", "value": 3.0e-6, "tie": "L1.sld"},
        {"name": "B.L1.isld", "value": 1e-7, "tie": "L1.isld"},
        {"name": "B.L1.roughness", "value": 6.0, "tie": "L1.roughness"},
        {"name": "B.L1.msld", "value": msld[1], "tie": "L1.msld"},
        {"name": "B.L2.sld", "value": 2.07e-6, "tie": "L2.sld"},
        {"name": "B.L2.roughness", "value": 3.0, "tie": "L2.roughness"},
        {"name": "mix.fraction", "value": shares[1]}, {"name": "mix.moment_scale",
                                                        "value": factor[1]},
        {"name": "mix.moment_angle", "value": 0.0},
        {"name": "S2.mix.fraction", "value": shares[2]},
        {"name": "S2.mix.moment_scale", "value": factor[2]}]
    out = evaluate_reflectivity(params, [
        {"q": Q.tolist(), "r": [1.0] * Q.size, "dr": [1.0] * Q.size, "spin": s, "stack": st}
        for st in (None, "S2") for s in ("+", "-")])
    for c, (k, sign) in zip(out["curves"], [(1, 1), (1, -1), (2, 1), (2, -1)], strict=True):
        a = parratt(Q, rows, sign, [0.0, msld[k], 0.0])
        b = parratt(Q, rows, sign, [0.0, factor[k] * msld[k], 0.0])
        np.testing.assert_allclose(c["model"], (1 - shares[k]) * a + shares[k] * b,
                                   rtol=1e-10, atol=0)


def test_the_sign_ambiguity_at_90_degrees_is_reported_for_a_data_sets_own_factor() -> None:
    rng = np.random.default_rng(8)
    first = random_first(rng, expr=False, layers=1)
    params = first + [{**p, "vary": False} for p in moment_domain(
        first, share=0.3, scale=0.7, angle=90.0)]
    params += [{"name": "S2.mix.moment_scale", "value": 0.4, "vary": True, "min": -1.0,
                "max": 1.0}]
    fit = fit_reflectivity(params, _channels(2, ["+", "-", "+-"]), max_nfev=5)
    notes = [w for w in fit["warnings"] if "sign of the moment" in w]
    assert len(notes) == 1 and "data set S2" in notes[0]
