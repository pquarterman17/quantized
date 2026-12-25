"""Transition temperatures against a tanh step whose numbers are known in closed form.

``M = -(1 - tanh((T - Tc) / w)) / 2`` is a shielding step from -1 to 0:

* midpoint and steepest slope at ``Tc``;
* the tangent at ``Tc`` meets the normal-state line (0) at ``Tc + w``;
* the 10 % and 90 % points at ``Tc +- w atanh(0.8)``, so the width is ``2 w atanh(0.8)``.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.transition_temperature import transition_temperature

TC, W = 9.2, 0.15
HALF = W * math.atanh(0.8)


def _step(n: int = 300, noise: float = 0.005, seed: int = 7) -> tuple[np.ndarray, np.ndarray]:
    t = np.linspace(5.0, 14.0, n)
    rng = np.random.default_rng(seed)
    return t, -0.5 * (1.0 - np.tanh((t - TC) / W)) + noise * rng.standard_normal(n)


def _rows(res: dict, branch: int = 0) -> dict[str, dict]:
    return {r["method"]: r for r in res["branches"][branch]["results"]}


def test_every_method_returns_the_known_numbers_within_its_error() -> None:
    t, m = _step()
    rows = _rows(transition_temperature(t, m, ["steepest", "two_tangent", "sc_step"]))
    for r in rows.values():
        assert r["ok"], r["reason"]
        assert not any("set by hand" in n for n in r["notes"])
    assert abs(rows["steepest"]["t"] - TC) <= rows["steepest"]["err"]
    assert rows["steepest"]["t"] == pytest.approx(TC, abs=0.03)
    assert abs(rows["two_tangent"]["t"] - (TC + W)) <= rows["two_tangent"]["err"]
    assert rows["two_tangent"]["t"] == pytest.approx(TC + W, abs=0.05)
    sc = rows["sc_step"]
    truth = {"t": TC, "onset": TC + W, "t10": TC + HALF, "t90": TC - HALF, "width": 2 * HALF}
    for key, want in truth.items():
        err = sc["err"] if key == "t" else sc[f"{key}_err"]
        assert abs(sc[key] - want) <= err, (key, sc[key], want, err)
    assert sc["t"] == pytest.approx(TC, abs=0.01)
    assert sc["width"] == pytest.approx(2 * HALF, abs=0.03)


def test_a_cooling_sweep_gives_the_same_numbers_as_a_warming_one() -> None:
    t, m = _step()
    warm = _rows(transition_temperature(t, m, ["sc_step"]))["sc_step"]
    res = transition_temperature(t[::-1], m[::-1], ["sc_step"])
    assert res["branches"][0]["direction"] == "cooling"
    cool = _rows(res)["sc_step"]
    for key in ("t", "onset", "t10", "t90", "width"):
        assert cool[key] == pytest.approx(warm[key], abs=1e-9)


@pytest.mark.parametrize("seed", [1, 2, 3, 4])
def test_a_flat_noisy_trace_reports_no_transition(seed: int) -> None:
    t = np.linspace(2.0, 300.0, 400)
    m = 1.0 + 0.01 * np.random.default_rng(seed).standard_normal(t.size)
    res = transition_temperature(t, m, ["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"])
    for r in res["branches"][0]["results"]:
        assert not r["ok"] and r["t"] is None, r


def test_a_hand_set_window_far_wider_than_the_step_is_flagged() -> None:
    t, m = _step(n=200, noise=0.01, seed=1)
    wide = _rows(transition_temperature(t, m, ["sc_step", "two_tangent", "steepest"], 1.5))
    sc = wide["sc_step"]
    assert sc["ok"]
    # the broadening the note is about: the width reads far outside its own error
    assert sc["width"] - 2 * HALF > 2 * sc["width_err"]
    note = [n for n in sc["notes"] if "set by hand" in n]
    assert len(note) == 1 and "width" in note[0] and "onset" in note[0]
    assert any("set by hand" in n for n in wide["two_tangent"]["notes"])
    assert not any("set by hand" in n for n in wide["steepest"]["notes"])
    # the number itself is still the one the window gives: the note changes no value
    assert sc["t"] == pytest.approx(TC, abs=0.03)


def test_a_hand_set_window_that_suits_the_step_is_not_flagged() -> None:
    t, m = _step(n=200, noise=0.01, seed=1)
    for window in (0.25, 0.45):
        rows = _rows(transition_temperature(t, m, ["sc_step", "two_tangent"], window))
        for r in rows.values():
            assert r["ok"]
            assert not any("set by hand" in n for n in r["notes"]), (window, r["notes"])
