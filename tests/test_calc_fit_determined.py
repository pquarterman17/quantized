"""When a fit must not be reported as converged, and how far it must converge."""

from __future__ import annotations

import numpy as np
from numpy.testing import assert_allclose
from numpy.typing import NDArray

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
