"""B-spline resampling with repeated X counts every point (scipy on the raw data)."""

from __future__ import annotations

import numpy as np
import pytest
from scipy.interpolate import splev, splrep

from quantized.calc.math_interp import bspline_resample

# each X measured three times, except the last
X = np.r_[np.repeat(np.arange(8.0), 3), 8.0]
Y = np.sin(X) + np.tile([0.1, -0.05, 0.02], 9)[: X.size]
MEANS = np.array([Y[X == v].mean() for v in np.unique(X)])


def test_residual_counts_every_input_point() -> None:
    res = bspline_resample(X, Y, n=9)
    assert res.y == pytest.approx(MEANS)
    assert res.residual == pytest.approx(float(np.sum((Y - MEANS[X.astype(int)]) ** 2)))


def test_smoothing_weights_repeated_points_by_their_count() -> None:
    within = float(np.sum((Y - MEANS[X.astype(int)]) ** 2))
    s = within + 0.5
    res = bspline_resample(X, Y, n=17, smoothing=s)
    counts = np.array([np.sum(X == v) for v in np.unique(X)])
    ref = splrep(np.unique(X), MEANS, w=np.sqrt(counts), k=3, s=0.5)
    assert res.y == pytest.approx(splev(res.x, ref))
    assert res.residual <= s * 1.01


def test_a_smoothing_below_the_scatter_at_repeated_x_is_refused() -> None:
    with pytest.raises(ValueError, match="repeated X"):
        bspline_resample(X, Y, n=9, smoothing=1e-6)
