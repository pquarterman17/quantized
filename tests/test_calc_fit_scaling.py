"""Special fits must not depend on the data's magnitude or x offset.

Reference: affine equivariance. Scaling or shifting x / y must scale or shift
the fitted coefficients by exactly the same factor; the unit-scale answer is
checked against an independent solution where one is cheap.
"""

from __future__ import annotations

from itertools import combinations

import numpy as np
import pytest
from numpy.typing import NDArray

from quantized.calc.fit_quantile import quantile_fit

F64 = NDArray[np.float64]


def _line_data() -> tuple[F64, F64]:
    rng = np.random.default_rng(0)
    x = np.linspace(0.0, 10.0, 41)
    y = 2.0 + 1.5 * x + rng.normal(size=41) * 0.2
    y[5] += 20.0
    y[30] -= 15.0
    return x, y


def _median_line_by_enumeration(x: F64, y: F64) -> tuple[float, float]:
    """L1 line: the optimum passes through two data points; try every pair."""
    best = (np.inf, 0.0, 0.0)
    for i, j in combinations(range(x.size), 2):
        b = (y[j] - y[i]) / (x[j] - x[i])
        a = y[i] - b * x[i]
        cost = float(np.sum(np.abs(y - a - b * x)))
        if cost < best[0]:
            best = (cost, a, b)
    return best[1], best[2]


@pytest.mark.parametrize(("sx", "sy"), [(1, 1e-9), (1, 1e-13), (1, 1e9), (1e-12, 1), (1e9, 1)])
def test_quantile_is_scale_equivariant(sx: float, sy: float) -> None:
    x, y = _line_data()
    a, b = _median_line_by_enumeration(x, y)
    ref = quantile_fit(x, y)
    got = quantile_fit(x * sx, y * sy)
    assert got["coefficients"] == pytest.approx([a * sy, b * sy / sx], rel=1e-9, abs=0.0)
    assert got["errors"] == pytest.approx(ref["errors"] * [sy, sy / sx], rel=1e-7, abs=0.0)


def test_quantile_polynomial_with_offset_x() -> None:
    x, y = _line_data()
    ref = quantile_fit(x, y, tau=0.5, degree=3)
    got = quantile_fit(x + 1000.0, y, tau=0.5, degree=3)  # used to refuse: "rank deficient"
    assert got["yFit"] == pytest.approx(ref["yFit"], rel=1e-7)
