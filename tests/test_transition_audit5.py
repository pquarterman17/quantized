"""Transition-temperature defects checked against curves of known shape (or with no transition)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.transition_temperature import transition_temperature

T = np.linspace(2.0, 300.0, 299)


def _rows(t: np.ndarray, m: np.ndarray, method: str, **kw: Any) -> list[dict[str, Any]]:
    res = transition_temperature(t, m, methods=[method], **kw)
    return [r for b in res["branches"] for r in b["results"]]


@pytest.mark.parametrize("method", ["steepest", "two_tangent", "chi_peak"])
def test_a_rounded_curved_background_has_no_transition(method: str) -> None:
    m = np.round((T / 300.0) ** 2 * 0.5, 2)
    assert not _rows(T, m, method)[0]["ok"]


@pytest.mark.parametrize("method", ["chi_peak", "fisher"])
def test_one_bad_point_on_a_paramagnet_is_not_a_neel_temperature(method: str) -> None:
    m = 10.0 / (T + 5.0) + 0.002 * np.random.default_rng(0).standard_normal(T.size)
    m[150] += 0.1
    assert not _rows(T, m, method)[0]["ok"]


def test_two_close_equal_steps_are_reported_as_two() -> None:
    t = np.linspace(2.0, 20.0, 361)
    rng = np.random.default_rng(1)
    for _ in range(3):
        m = 0.5 * 0.5 * (1 + np.tanh((t - 9.0) / 0.3)) + 0.5 * 0.5 * (1 + np.tanh((t - 9.8) / 0.3))
        row = _rows(t, m + 0.003 * rng.standard_normal(t.size), "steepest")[0]
        assert not row["ok"]
        assert "Two features" in row["reason"]


def test_a_window_below_the_floor_runs_at_the_floor_and_says_so() -> None:
    t = np.linspace(2.0, 20.0, 91)
    m = 0.5 * (1 + np.tanh((t - 9.3) / 0.33))
    m = m + 0.002 * np.random.default_rng(2).standard_normal(t.size)
    narrow = _rows(t, m, "two_tangent", window=0.2)[0]
    floor = _rows(t, m, "two_tangent", window=0.6)[0]
    assert narrow["window_k"] == pytest.approx(0.6)
    assert narrow["t"] == pytest.approx(floor["t"])
    assert any("0.6 K was used" in n for n in narrow["notes"])


@pytest.mark.parametrize("noise", [0.0, 1e-3])
@pytest.mark.parametrize("window", [5.0, 8.0, 12.0])
def test_a_window_wider_than_a_single_step_does_not_split_it(window: float, noise: float) -> None:
    t = np.linspace(2.0, 100.0, 197)
    m = 0.5 * (1 - np.tanh((t - 50.2) / 1.5))
    m = m + noise * np.random.default_rng(0).standard_normal(t.size)
    row = _rows(t, m, "steepest", window=window)[0]
    assert row["ok"], row["reason"]
    assert row["t"] == pytest.approx(50.2, abs=0.3)


def test_two_steps_further_apart_than_the_window_are_still_two() -> None:
    t = np.linspace(2.0, 100.0, 197)
    m = 0.5 * (2 - np.tanh((t - 45.0) / 0.8) - np.tanh((t - 51.0) / 0.8))
    row = _rows(t, m, "steepest", window=5.0)[0]
    assert not row["ok"]
    assert "Two features" in row["reason"]
