"""Repeated readings at one x (three moments per temperature): find the groups.

Pure calc layer. A magnetometer logs several readings at each set temperature, so x
repeats (``2.00, 2.00, 2.00, 3.00, 3.00, 3.00``, or within 0.01 K of each other).
A derivative taken row to row divides a noise difference by an almost-zero dx and
returns values hundreds of times too large. The honest derivative is that of the
MEAN reading at each x, shown on every row of its group.

Grouping is accepted only when it is unmistakably repeated readings. Three limits on the
step within one group are tried in turn: a quarter of the mean point spacing; the same but
no more than 2% of x (log-spaced data, or a short run plus one distant point); exact
equality. A grouping is taken only if every group is at least five times tighter than the
gap to the next one and, where its x values differ at all, at least three x values were
read repeatedly, they are most of the groups, and most agree within 2% of x. Distinct x
values are therefore not merged just because one far point makes them look close. Groups
that step evenly in one direction are narrow scan windows, not repeats, and are left alone.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

__all__ = ["group_means", "reading_groups"]

_TIGHT = 0.25
_SEPARATION = 5.0
_SAME = 0.02  # readings of one x agree within 2% of that x
_EVEN = 0.2  # steps of a scan window agree within 20% of their mean


def _are_scan_windows(x: NDArray[np.float64], starts: NDArray[np.intp]) -> bool:
    """Whether most groups of three or more rows step evenly in one direction."""
    even = total = 0
    for part in np.split(x, starts[1:]):
        step = np.diff(part)
        if step.size < 2 or not bool(np.any(step)):
            continue
        total += 1
        even += bool(np.ptp(step) <= _EVEN * abs(float(step.mean())))
    return 2 * even > total


def reading_groups(x: NDArray[np.float64]) -> NDArray[np.intp] | None:
    """Group id per row (consecutive rows sharing an x), or ``None`` without repeated readings."""
    n = x.size
    if n < 4 or not bool(np.all(np.isfinite(x))) or float(np.ptp(x)) <= 0:
        return None
    step = np.abs(np.diff(x))
    size = np.maximum(np.abs(x[1:]), np.abs(x[:-1]))
    even = np.full(n - 1, _TIGHT * float(np.ptp(x)) / (n - 1))
    # Scatter small against an even spacing, then against x itself (log-spaced), then equal x only.
    for limit in (even, np.minimum(even, _SAME * size), np.zeros(n - 1)):
        new_group = np.concatenate([[True], step > limit])
        starts = np.flatnonzero(new_group)
        if not 2 <= starts.size < n:
            continue  # every row is its own x (or all are one)
        gid = np.cumsum(new_group) - 1
        spread = np.maximum.reduceat(x, starts) - np.minimum.reduceat(x, starts)
        centres = group_means(x, gid)
        gap = np.concatenate([[np.inf], np.abs(np.diff(centres)), [np.inf]])
        apart = np.minimum(gap[1:], gap[:-1]) > _SEPARATION * np.maximum(
            spread, np.finfo(float).tiny
        )
        if not bool(np.all(apart)) or float(spread.max()) > even[0]:
            continue
        repeated = np.bincount(gid) > 1
        same = spread[repeated] <= _SAME * np.abs(centres[repeated])
        # Nearby but different x values also sit close together against one far point: take scatter
        # for repeats only where most x values were read repeatedly and most agree with their x.
        if bool(np.any(spread > 0)) and not (
            np.count_nonzero(repeated) >= 3
            and np.count_nonzero(repeated) * 2 > starts.size
            and np.count_nonzero(same) * 2 > same.size
            and not _are_scan_windows(x, starts)
        ):
            continue
        return np.asarray(gid, dtype=np.intp)
    return None


def group_means(values: NDArray[np.float64], gid: NDArray[np.intp]) -> NDArray[np.float64]:
    """Mean of ``values`` per group (NaN ignored; NaN for an all-NaN group)."""
    count = int(gid.max()) + 1
    ok = np.isfinite(values)
    hits = np.bincount(gid[ok], minlength=count)
    total = np.bincount(gid[ok], weights=values[ok], minlength=count)
    out = np.full(count, np.nan)
    return np.asarray(np.divide(total, hits, out=out, where=hits > 0), dtype=np.float64)
