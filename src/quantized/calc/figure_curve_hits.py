"""Which curves of a figure pass through a box (a legend's): the question the legend fit asks.

Every segment is tested, not the points alone: on a spectrum of thousands of points the side of a
tall peak crosses a legend between two points. A short curve counts when it is a plotted series (it
has a name of its own); a bracket, a whisker or a guide line has none. Pure layer.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.figure import Figure

__all__ = ["crosses_box", "curve_hits"]

_STRETCHES = 1000  # a longer curve is read as this many stretches (more than a plot has pixels)
_SHORT = 6


def _outline(xy: Any) -> Any:
    """A long curve with the first, last, lowest, highest, leftmost and rightmost point of each of
    :data:`_STRETCHES` stretches, in their order: every peak keeps its full height."""
    k = len(xy) // _STRETCHES
    if k <= _SHORT:
        return xy
    n = len(xy) // k
    cut = xy[: n * k].reshape(n, k, 2)
    blank = ~np.isfinite(cut).all(axis=2, keepdims=True)
    low, high = np.where(blank, np.inf, cut), np.where(blank, -np.inf, cut)
    ends = np.tile([0, k - 1], (n, 1))
    at = np.sort(np.concatenate([ends, low.argmin(axis=1), high.argmax(axis=1)], axis=1), axis=1)
    rows = (at + np.arange(n)[:, None] * k).ravel()
    return np.concatenate([xy[rows], xy[n * k :]])


def _points(ln: Any) -> Any:
    """The line's data, a long one as its outline; kept on the line, for a legend asks often."""
    raw = ln.get_xydata()
    known = getattr(ln, "_qz_outline", None)
    if known is None or known[0] is not raw:
        known = (raw, _outline(np.ma.filled(raw, np.nan)))
        ln._qz_outline = known
    return known[1]


def crosses_box(pts: Any, box: tuple[float, float, float, float]) -> bool:
    """Does the line through ``pts`` ((n, 2) pixels, a row with NaN is a gap) enter ``box``?"""
    a, b = pts[:-1], pts[1:]
    lo, hi = np.array(box[:2]), np.array(box[2:])
    near = ((np.minimum(a, b) < hi) & (np.maximum(a, b) > lo)).all(axis=1)  # False for a NaN row
    a, b = a[near], b[near]
    if not len(a):
        return False
    d = b - a
    with np.errstate(divide="ignore", invalid="ignore"):  # clip each segment to the box
        t0, t1 = (lo - a) / d, (hi - a) / d
    flat = d == 0  # parallel to an edge and, as ``near`` says, between the two edges
    enter = np.where(flat, 0.0, np.minimum(t0, t1)).max(axis=1)
    leave = np.where(flat, 1.0, np.maximum(t0, t1)).min(axis=1)
    return bool((np.maximum(enter, 0.0) < np.minimum(leave, 1.0)).any())


def curve_hits(fig: Figure, bb: Any) -> int:
    """How many curves (lines of seven points or more, a named series, or a reference line) pass
    through the box ``bb``."""
    n = 0
    box = (float(bb.x0), float(bb.y0), float(bb.x1), float(bb.y1))
    for ax in fig.axes:
        for ln in ax.lines:
            if not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            if ln.get_linestyle() in ("None", "", " "):
                continue
            xy = _points(ln)
            name = str(ln.get_label() or "")
            short = len(xy) <= _SHORT and (not name or name.startswith("_"))
            if len(xy) < 2 or (short and not str(ln.get_gid() or "").startswith("refline:")):
                continue
            with np.errstate(invalid="ignore", divide="ignore"):
                pts = np.asarray(ln.get_transform().transform(xy), dtype=float)
            pts[~np.isfinite(pts).all(axis=1)] = np.nan
            n += crosses_box(pts, box)
    return n
