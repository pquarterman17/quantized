"""Repeated readings at one x (three moments per temperature): find the groups.

Pure calc layer. A magnetometer logs several readings at each set temperature, so x
repeats (``2.00, 2.00, 2.00, 3.00, 3.00, 3.00``, or within 0.01 K of each other).
A derivative taken row to row divides a noise difference by an almost-zero dx and
returns values hundreds of times too large. The honest derivative is that of the
MEAN reading at each x, shown on every row of its group.

Grouping is accepted only when it is unmistakably repeated readings: every group is
tight (within a quarter of the mean point spacing) AND at least five times tighter than
the gap to the next group. Evenly or log-spaced data never qualifies.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["group_means", "reading_groups"]

_TIGHT = 0.25
_SEPARATION = 5.0


def reading_groups(x: NDArray[np.float64]) -> NDArray[np.intp] | None:
    """Group id per row (consecutive rows sharing an x), or ``None`` without repeated readings."""
    n = x.size
    if n < 4 or not bool(np.all(np.isfinite(x))):
        return None
    span = float(np.ptp(x))
    if span <= 0:
        return None
    tol = _TIGHT * span / (n - 1)
    step = np.abs(np.diff(x))
    new_group = np.concatenate([[True], step > tol])
    gid = np.cumsum(new_group) - 1
    if int(gid[-1]) + 1 == n:
        return None  # every row is its own x
    count = int(gid[-1]) + 1
    starts = np.flatnonzero(new_group)
    spread = np.maximum.reduceat(x, starts) - np.minimum.reduceat(x, starts)
    centres = group_means(x, gid)
    if count < 2 or float(spread.max()) > tol:
        return None
    gaps = np.abs(np.diff(centres))
    if float(gaps.min()) <= _SEPARATION * max(float(spread.max()), np.finfo(float).tiny):
        return None
    return np.asarray(gid, dtype=np.intp)


def group_means(values: NDArray[np.float64], gid: NDArray[np.intp]) -> NDArray[np.float64]:
    """Mean of ``values`` per group (NaN ignored; NaN for an all-NaN group)."""
    count = int(gid.max()) + 1
    ok = np.isfinite(values)
    hits = np.bincount(gid[ok], minlength=count)
    total = np.bincount(gid[ok], weights=values[ok], minlength=count)
    out = np.full(count, np.nan)
    return np.asarray(np.divide(total, hits, out=out, where=hits > 0), dtype=np.float64)
