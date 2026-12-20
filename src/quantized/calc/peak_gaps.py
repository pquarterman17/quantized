"""Close the gaps rows leave in a scan before the peak search reads it.

Every step of the residual finder (SNIP background, second-difference noise, smoothed
excess, the matched filter) works in SAMPLE space: it takes neighbouring samples to be
one step apart. Rows removed from a scan (excluded, filtered, a bad point) make one step
two or more times as long, and on smooth data that is a kink the finder cannot tell from
a feature: a plain parabola with one row left out came back with a candidate "750936
sigma above its surroundings" beside the gap, because noise-free data has no noise to
measure the kink against. The search therefore sees the scan on its own grid: each gap
is filled with the samples that grid would hold there, read off a shape-preserving cubic
(PCHIP) through the nearest points on each side. It is exact for a line and close for a
curve, and between two points it never leaves the range of the two, so a gap sample
carries no feature the data do not, whatever the noise at its ends (a plain cubic bulged
over a long gap in noisy data and made a peak). The peaks are found on that grid and the
background is handed back at the scan's own rows. Pure; a scan with no gap, or with no
regular step to put a grid on, passes through untouched.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray
from scipy.interpolate import PchipInterpolator

__all__ = ["fill_gaps"]

#: A step this many times the typical one is a gap.
GAP_FACTOR = 1.5
#: At least this share of the steps must be the typical one (a scan with a regular step);
#: a variable-step scan is left as it is.
REGULAR_SHARE = 0.8
#: Points taken from each side of a gap to read its samples from.
_SIDE = 4


def fill_gaps(
    x: NDArray[np.float64], y: NDArray[np.float64],
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.bool_]] | None:
    """``(x_grid, y_grid, own)``: the scan with its gaps filled, and which entries of the
    grid are the scan's own rows (``grid[own]`` is the scan again); ``None`` when there
    is nothing to fill."""
    n = x.size
    if n < 8 or not (np.isfinite(x).all() and np.isfinite(y).all()):
        return None
    d = np.diff(x)
    if not bool((d > 0).all()):
        return None
    step = float(np.median(d))
    if float(np.mean(np.abs(d - step) <= 0.05 * step)) < REGULAR_SHARE:
        return None
    gaps = np.flatnonzero(d > GAP_FACTOR * step)
    missing = [max(int(round(d[g] / step)) - 1, 0) for g in gaps]
    if not any(missing) or sum(missing) > n:
        return None
    xs: list[NDArray[np.float64]] = []
    ys: list[NDArray[np.float64]] = []
    own: list[NDArray[np.bool_]] = []
    start = 0
    for g, k in zip(gaps.tolist(), missing, strict=True):
        xs.append(x[start : g + 1])
        ys.append(y[start : g + 1])
        own.append(np.ones(g + 1 - start, dtype=bool))
        if k:
            lo, hi = max(g - _SIDE + 1, 0), min(g + 1 + _SIDE, n)
            fill_x = x[g] + (x[g + 1] - x[g]) * np.arange(1, k + 1) / (k + 1)
            xs.append(fill_x)
            ys.append(np.asarray(PchipInterpolator(x[lo:hi], y[lo:hi])(fill_x), dtype=float))
            own.append(np.zeros(k, dtype=bool))
        start = g + 1
    xs.append(x[start:])
    ys.append(y[start:])
    own.append(np.ones(n - start, dtype=bool))
    return np.concatenate(xs), np.concatenate(ys), np.concatenate(own)
