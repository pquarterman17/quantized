"""The exact polynomial solve (``fit_poly_rescue``) inside the solver that works in the
data's own units (``fit_scaling``): neither may undo what the other gives."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray

from quantized.calc.fitting import curve_fit

Arr = NDArray[np.float64]


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def _noise(n: int, seed: int = 0) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


@pytest.mark.parametrize("sy", [1e-9, 1.0, 1e9])
def test_a_strict_model_may_raise_any_error_at_the_polynomial_probes(sy: float) -> None:
    x = np.linspace(0, 10, 60)
    y = sy * (3 * np.exp(-x / 2) + 0.02 * _noise(60))

    def strict(xx: Arr, p: Arr) -> Arr:
        if not 0 < p[1] <= 20:
            raise RuntimeError("tau out of range")
        return np.asarray(p[0] * np.exp(-xx / p[1]), dtype=float)

    out = curve_fit(x, y, strict, [2 * sy, 3.0])
    assert out["exitFlag"] == 1
    assert_allclose(out["params"], [3 * sy, 2], rtol=0.05)


def test_the_exact_solve_does_not_leave_a_strict_models_domain() -> None:
    x = 1.7e9 + np.linspace(0, 100, 40)

    def strict(xx: Arr, p: Arr) -> Arr:
        if abs(p[0]) > 10:
            raise ValueError("slope out of range")
        return _line(xx, p)

    out = curve_fit(x, 20 * (x - 1.7e9), strict, [1.0, -1.7e9], calc_errors=False)
    assert abs(out["params"][0]) <= 10


@pytest.mark.parametrize("bad", [np.inf, np.nan])
@pytest.mark.parametrize("sy", [1e-9, 1.0, 1e200])
def test_a_start_that_is_not_a_number_is_not_reported_as_a_fit(bad: float, sy: float) -> None:
    x = np.linspace(0, 10, 40)
    y = sy * (2 * x + 1)
    with np.errstate(all="ignore"):
        free = curve_fit(x, y, _line, [bad, 1.0], max_iter=50)
        held = curve_fit(x, y, _line, [bad, 1.0], fixed=[True, False], max_iter=50)
    assert free["exitFlag"] == held["exitFlag"] == 0
