"""When a fit must not be reported as converged, and how far it must converge."""

from __future__ import annotations

import numpy as np
from numpy.testing import assert_allclose
from numpy.typing import NDArray

from quantized.calc.fit_covariance import RANK_TOL, rank_deficient
from quantized.calc.fit_polish import polish
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

Arr = NDArray[np.float64]
X = np.linspace(0.1, 10, 60)


def _noise(seed: int) -> Arr:
    return np.asarray(0.05 * np.random.default_rng(seed).standard_normal(X.size), dtype=float)


def _saturation(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x / (p[1] + x) + p[2], dtype=float)


def test_a_start_decades_above_the_optimum_converges_as_far_as_a_near_one() -> None:
    y = 5 * X / (2 + X) + 1 + _noise(1)
    near = curve_fit(X, y, _saturation, [5, 2, 1])
    for p0 in ([43190.036, 1.425, 0.8485], [6.05e5, 1.425, 0.8485], [3.0, 1.0, 1e6]):
        far = curve_fit(X, y, _saturation, p0)
        assert far["exitFlag"] == 1
        assert_allclose(far["params"], near["params"], rtol=1e-7)
    joint = global_curve_fit(
        [(X, y)], _saturation, ["a", "b", "c"], [], init_guess=[[43190.036, 1.425, 0.8485]]
    )
    assert_allclose(joint["params"][0], near["params"], rtol=1e-7)


def _decay(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


DECAY = 3 * np.exp(-X / 2) + 0.5 + _noise(3)


def test_rank_deficiency_is_the_normalised_singular_value_ratio() -> None:
    a, b = X, X**2
    assert not rank_deficient(np.column_stack([a, 1e-30 * b]))  # units alone are not it
    assert rank_deficient(np.column_stack([a, 0 * b]))
    assert rank_deficient(np.column_stack([a, a + 0.01 * RANK_TOL * b / 10]))
    assert not rank_deficient(np.column_stack([a, a + 1e4 * RANK_TOL * b / 10]))


def test_polish_does_not_step_out_of_a_rank_deficient_point() -> None:
    # tau so short that only the first sample feels it: a step would send a to
    # ~1e12 to fit that sample exactly.
    start = np.array([-0.0044, 0.0037, 1.0864893])
    free, inf = [0, 1, 2], np.full(3, np.inf)
    out = polish(lambda p: DECAY - _decay(X, p), start, free, -inf, inf, 10.0)
    assert np.array_equal(out, start)


def test_polish_does_not_step_onto_a_rank_deficient_point() -> None:
    # The full step from a well-posed point lands where the two columns coincide.
    x = np.linspace(1.0, 2.0, 20)

    def resid(p: Arr) -> Arr:
        return np.asarray(2 * x - (p[0] * x + np.abs(p[1]) * x**2), dtype=float)

    inf = np.array([np.inf, np.inf])
    out = polish(resid, np.array([1.0, 1.0]), [0, 1], -inf, inf, 10.0)
    assert out[1] != 0.0
