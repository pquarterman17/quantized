"""The fitters on data far from unit magnitude: parameters, errors, R² and bands.

The oracle throughout is scipy ``curve_fit`` on the SAME problem rescaled to
order 1, mapped back: a least-squares answer does not depend on the units.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray
from scipy.optimize import curve_fit as scipy_fit

from quantized.calc.fit_simplex import nudge_inside
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

Arr = NDArray[np.float64]


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def _decay(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


def _peak(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2 * p[2] ** 2)) + p[3], dtype=float)


Model = Callable[[Arr, Arr], Arr]


def _reference(
    fcn: Model, x: Arr, y: Arr, truth: list[float], sx: float, scale: Arr, sy: float
) -> tuple[Arr, Arr]:
    def unit(xx: Arr, *q: float) -> Arr:
        return fcn(xx * sx, np.asarray(q) * scale) / sy

    q, cov = scipy_fit(unit, x, y / sy, p0=truth)
    return np.asarray(q * scale), np.asarray(np.sqrt(np.diag(cov)) * scale)


def _check(out: dict[str, Any], ref: Arr, se: Arr) -> None:
    assert out["exitFlag"] == 1, out["warnings"]
    assert np.max(np.abs(out["params"] - ref) / se) < 0.05
    assert_allclose(out["errors"], se, rtol=0.02)


@pytest.mark.parametrize("sy", [1e-12, 1e-9, 1e12])
def test_line_in_tiny_or_huge_units(sy: float) -> None:
    x = np.linspace(0, 1, 60)
    y = sy * (2 * x + 1 + 0.02 * np.random.default_rng(3).standard_normal(60))
    scale = np.array([sy, sy])
    ref, se = _reference(_line, x, y, [2, 1], 1.0, scale, sy)
    _check(curve_fit(x, y, _line, list(np.array([1, 0.5]) * sy)), ref, se)
    g = global_curve_fit([(x, y)], _line, ["m", "b"], None, init_guess=[[sy, 0.5 * sy]])
    assert np.max(np.abs(np.asarray(g["params"][0]) - ref) / se) < 0.05
    assert_allclose(g["errors"][0], se, rtol=0.02)


@pytest.mark.parametrize(("sy", "sx"), [(1e-12, 1e-9), (1e-6, 1e6), (1e12, 1e-9)])
def test_peak_in_mixed_units(sy: float, sx: float) -> None:
    x = np.linspace(-5, 5, 80)
    scale = np.array([sy, sx, sx, sy])
    truth = [4, 0.3, 0.8, 1]
    y = _peak(x * sx, np.asarray(truth) * scale)
    y = y + 0.02 * sy * np.random.default_rng(3).standard_normal(80)
    ref, se = _reference(_peak, x, y, truth, sx, scale, sy)
    start = list(np.array([3, 0.1, 1.2, 0.5]) * scale)
    _check(curve_fit(x * sx, y, _peak, start, lower=[-np.inf, -np.inf, 0, -np.inf]), ref, se)


def test_zero_start_offset_on_large_data() -> None:
    x = np.linspace(0, 5, 60)
    sy = 1e6
    scale = np.array([sy, 1.0, sy])
    truth = [3, 1.2, 0.5]
    y = _decay(x, np.asarray(truth) * scale)
    y = y + 0.02 * sy * np.random.default_rng(2).standard_normal(60)
    ref, se = _reference(_decay, x, y, truth, 1.0, scale, sy)
    _check(curve_fit(x, y, _decay, [2 * sy, 2.0, 0.0], lower=[-np.inf, 0, -np.inf]), ref, se)


def test_a_tiny_start_above_a_zero_bound_is_not_nudged_away() -> None:
    # A 2e-9 s time constant is a value, not "on the bound": it used to be moved
    # to 1e-3, where the model is flat. A start ON the bound is still moved in.
    lo, hi = np.zeros(3), np.array([np.inf, np.inf, 1.0])
    out = nudge_inside(np.array([2e-9, 0.0, 1e-9]), lo, hi, [0, 1, 2])
    assert_allclose(out, [2e-9, 1e-3, 1e-9], rtol=1e-12)


@pytest.mark.parametrize(("offset", "amp"), [(1e6, 20.0), (1e8, 200.0)])
def test_errors_of_a_peak_on_a_large_baseline(offset: float, amp: float) -> None:
    x = np.linspace(-5, 5, 80)
    y = _peak(x, np.array([amp, 0.3, 0.8, offset]))
    y = y + np.random.default_rng(3).standard_normal(80)

    def shifted(xx: Arr, a: float, m: float, s: float, c: float) -> Arr:
        return np.asarray(_peak(xx, np.array([a, m, s, c])), dtype=float)

    _, cov = scipy_fit(shifted, x, y - offset, p0=[amp, 0.3, 0.8, 0])
    out = curve_fit(x, y, _peak, [0.8 * amp, 0.1, 1, offset])
    assert_allclose(out["errors"], np.sqrt(np.diag(cov)), rtol=0.02)


def test_errors_of_a_narrow_line_at_a_large_position() -> None:
    x = 5e9 + np.linspace(-5e3, 5e3, 80)
    y = _peak(x, np.array([20, 5e9 + 200, 1e3, 0]))
    y = y + 0.5 * np.random.default_rng(3).standard_normal(80)
    out = curve_fit(x, y, _peak, [18, 5e9, 1.2e3, 0])
    _, cov = scipy_fit(
        lambda xx, a, m, s, c: _peak(xx, np.array([a, m, s, c])), x - 5e9, y, p0=[20, 200, 1e3, 0]
    )
    assert_allclose(out["errors"], np.sqrt(np.diag(cov)), rtol=0.02)
