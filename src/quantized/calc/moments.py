"""Shared sample-moment statistics (pure numpy).

One home for the bias-corrected excess kurtosis so descriptive statistics and
the fit residual diagnostics cannot drift apart again (owner decision
2026-11-29: "Use G2 everywhere").
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import ArrayLike


def excess_kurtosis_g2(x: ArrayLike) -> float:
    """Bias-corrected excess kurtosis G2 of a 1-D sample.

    Equals ``scipy.stats.kurtosis(x, bias=False)`` (Excel KURT, Origin): the
    fourth moment is taken over the POPULATION variance squared (ddof=0),
    then ``G2 = (n-1)/((n-2)(n-3)) * ((n+1) g2 + 6)`` with ``g2 = m4/m2^2 - 3``.
    Returns NaN for fewer than 4 points or a zero-variance sample (G2 is
    undefined there). The result is scale-free, so callers may pass data
    already divided by a scale factor.
    """
    a = np.asarray(x, dtype=float).ravel()
    n = int(a.size)
    if n < 4:
        return math.nan
    d = a - float(np.mean(a))
    m2 = float(np.mean(d**2))
    if not m2 > 0.0:
        return math.nan
    g2 = float(np.mean(d**4)) / m2**2 - 3.0
    return (n - 1) / ((n - 2) * (n - 3)) * ((n + 1) * g2 + 6.0)
