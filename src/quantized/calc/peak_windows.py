"""Where each detected peak's fit may look: its own window.

One rule for "Fit each" (``frontend/src/lib/peakFitReview.ts::fitWindows``, which
this mirrors line for line) and for the bounded joint fit: +-``WINDOW_HALF_FWHM``
detected FWHM around the detected centre, cut at the midpoint to the nearest
neighbouring centre on each side, so no two windows overlap and a fit cannot
walk onto the next peak. Pure.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

__all__ = ["WINDOW_HALF_FWHM", "fit_windows"]

WINDOW_HALF_FWHM = 3.0


def fit_windows(
    centers: Sequence[float], fwhms: Sequence[float]
) -> tuple[list[float], list[float]]:
    """``(lo, hi)`` per peak, in input order. A missing or non-positive FWHM counts as 1."""
    n = len(centers)
    half = [(f if math.isfinite(f) and f > 0 else 1.0) * WINDOW_HALF_FWHM for f in fwhms]
    lo = [centers[i] - half[i] for i in range(n)]
    hi = [centers[i] + half[i] for i in range(n)]
    order = sorted(range(n), key=lambda i: centers[i])
    for k, i in enumerate(order):
        if k > 0:
            lo[i] = max(lo[i], (centers[order[k - 1]] + centers[i]) / 2)
        if k < n - 1:
            hi[i] = min(hi[i], (centers[i] + centers[order[k + 1]]) / 2)
    return lo, hi
