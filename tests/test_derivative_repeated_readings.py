"""dM/dT with several readings per temperature: the mean reading is differentiated, not noise."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.processing import derivative
from quantized.calc.repeated_readings import reading_groups


def _readings(reps: int = 3, seed: int = 4):
    rng = np.random.default_rng(seed)
    temps = np.arange(2.0, 16.0)
    t = np.repeat(temps, reps) + rng.normal(0, 0.004, temps.size * reps)
    truth = 5.0 / temps  # M = 5/T, so dM/dT = -5/T^2
    m = np.repeat(truth, reps) + rng.normal(0, 1e-4, temps.size * reps)
    return temps, t, m


def test_derivative_with_repeated_readings_is_the_slope_of_the_mean_curve() -> None:
    temps, t, m = _readings()
    d = derivative(t, m)
    assert d.shape == m.shape
    per_group = d.reshape(-1, 3)
    assert np.allclose(per_group, per_group[:, :1])  # one value per temperature, on each of its rows  # noqa: E501
    inner = per_group[2:-2, 0]
    assert inner == pytest.approx(-5.0 / temps[2:-2] ** 2, rel=0.12)


def test_exactly_repeated_x_does_not_blow_up() -> None:
    t = np.repeat(np.arange(1.0, 11.0), 3)
    m = np.repeat(2.0 * np.arange(1.0, 11.0), 3)
    assert derivative(t, m) == pytest.approx(2.0)


def test_evenly_and_log_spaced_x_are_never_grouped() -> None:
    assert reading_groups(np.linspace(0, 10, 50)) is None
    assert reading_groups(np.logspace(0, 3, 60)) is None
    x = np.linspace(0, 10, 50)
    assert derivative(x, x**2) == pytest.approx(2 * x, abs=0.25)
