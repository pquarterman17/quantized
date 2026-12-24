"""Exact handling of constant samples.

``np.mean([0.1] * 3)`` is ``0.10000000000000002``, so a constant sample gets a
standard deviation of ~1.7e-17 instead of 0, and every statistic that divides
by it (skewness, t, F, p) is rounding noise. Test ``is_constant`` first.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["exact_mean", "exact_var", "is_constant"]


def is_constant(x: NDArray[np.float64]) -> bool:
    """True when ``x`` is non-empty and every value is the same number."""
    return bool(x.size) and bool(np.all(x == x[0]))


def exact_mean(x: NDArray[np.float64]) -> float:
    return float(x[0]) if is_constant(x) else float(np.mean(x))


def exact_var(x: NDArray[np.float64]) -> float:
    """Sample variance (ddof = 1), exactly 0 for a constant sample."""
    return 0.0 if is_constant(x) else float(np.var(x, ddof=1))
