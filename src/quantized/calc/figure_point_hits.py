"""How many data POINTS a box covers (pure layer: numpy and matplotlib transforms only).

``figure_ink_hits.marker_hits`` counts SERIES a box touches, so a plot with one scatter series
cannot tell a box over three points from a box over three hundred. A table that has to move
off a note uses this count to choose the place that hides fewest points. Boxes are display
pixels (y up). Reads the (probe) figure, draws nothing.
"""

from __future__ import annotations

from typing import Any

import numpy as np

__all__ = ["ink_samples", "point_hits"]

_NONE = (None, "None", "none", "", " ", "nothing")


def _inside(pts: Any, bb: Any, r: float) -> int:
    pts = np.asarray(pts, dtype=float)
    if pts.ndim != 2 or not len(pts):
        return 0
    ok = (
        np.isfinite(pts).all(axis=1)
        & (pts[:, 0] > bb.x0 - r) & (pts[:, 0] < bb.x1 + r)
        & (pts[:, 1] > bb.y0 - r) & (pts[:, 1] < bb.y1 + r)
    )
    return int(ok.sum())


def point_hits(fig: Any, bb: Any) -> int:
    """Symbols (markers of a line, or scatter points; shown) touching ``bb``."""
    n = 0
    for ax in fig.axes:
        for ln in ax.lines:
            if ln.get_marker() in _NONE or not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            xy = np.ma.filled(ln.get_xydata(), np.nan)
            if not len(xy):
                continue
            pt = 0.5 * float(ln.get_markersize()) + float(ln.get_markeredgewidth())
            r = pt * fig.dpi / 72.0
            n += _inside(ln.get_transform().transform(xy), bb, r)
        for sc in ax.collections:
            if not hasattr(sc, "get_sizes") or not getattr(sc, "_qz_shown", sc.get_visible()):
                continue
            off: Any = np.ma.filled(np.ma.asarray(sc.get_offsets(), dtype=float), np.nan)
            if not len(off):
                continue
            sizes = np.asarray(sc.get_sizes(), dtype=float)
            half = float(np.sqrt(max(sizes.max(), 0.0))) / 2.0 if sizes.size else 0.0
            n += _inside(sc.get_offset_transform().transform(off), bb, half * fig.dpi / 72.0)
    return n


def _along(a: Any, b: Any, frame: Any) -> Any:
    """Points every 2 px along the segments ``a -> b`` (pixels, in drawing order), clipped to
    ``frame`` (x0, y0, x1, y1). The distance runs on from one segment to the next: a dense curve,
    each of whose steps is under 2 px, is sampled like any other."""
    d = b - a
    lo, hi = np.zeros(len(a)), np.ones(len(a))
    for k in (0, 1):  # the part of each segment inside the frame, per direction
        flat = d[:, k] == 0
        inside = (a[:, k] >= frame[k]) & (a[:, k] <= frame[k + 2])
        step = np.where(flat, 1.0, d[:, k])
        t = np.sort(np.stack([(frame[k] - a[:, k]) / step, (frame[k + 2] - a[:, k]) / step]), 0)
        lo = np.where(flat, np.where(inside, lo, 2.0), np.maximum(lo, t[0]))
        hi = np.where(flat, hi, np.minimum(hi, t[1]))
    keep = hi >= lo
    a, d, lo, hi = a[keep], d[keep], lo[keep], hi[keep]
    if len(a) == 0:
        return np.zeros((0, 2))
    length = np.hypot(*d.T) * (hi - lo)
    end = np.cumsum(length)
    at = np.arange(1.0, max(float(end[-1]), 1.5), 2.0)
    i = np.minimum(np.searchsorted(end, at), len(a) - 1)
    share = (at - (end[i] - length[i])) / np.where(length[i] > 0, length[i], 1.0)
    return a[i] + d[i] * (lo[i] + (hi[i] - lo[i]) * np.clip(share, 0.0, 1.0))[:, None]


def ink_samples(fig: Any, ax: Any) -> Any:
    """Display-pixel samples of everything drawn as data on ``ax``: (n, 3) rows of x, y, weight.

    A symbol weighs 3, a sample along a line 1 (every 2 px of its length, so a line
    counts where it crosses a box whether its points are far apart or dense).
    Capped near 60 000 rows."""
    rows: list[Any] = []
    for ln in ax.lines:
        if not getattr(ln, "_qz_shown", ln.get_visible()):
            continue
        xy = np.ma.filled(ln.get_xydata(), np.nan)
        if len(xy) == 0:
            continue
        raw = np.asarray(ln.get_transform().transform(xy), dtype=float)
        shown = np.isfinite(raw).all(axis=1)
        pts = raw[shown]
        if len(pts) == 0:
            continue
        marked = ln.get_marker() not in _NONE
        if marked:
            rows.append(np.column_stack([pts, np.full(len(pts), 3.0)]))
        joined = shown[1:] & shown[:-1]  # a line breaks at a blank row: no ink across the gap
        if joined.any() and ln.get_linestyle() not in ("None", "none", "", " "):
            along = _along(raw[:-1][joined], raw[1:][joined], ax.bbox.extents)
            rows.append(np.column_stack([along, np.ones(len(along))]))
    for sc in ax.collections:
        if not hasattr(sc, "get_sizes") or not getattr(sc, "_qz_shown", sc.get_visible()):
            continue
        off: Any = np.ma.filled(np.ma.asarray(sc.get_offsets(), dtype=float), np.nan)
        if len(off) == 0:
            continue
        pts = np.asarray(sc.get_offset_transform().transform(off), dtype=float)
        pts = pts[np.isfinite(pts).all(axis=1)]
        if len(pts):
            rows.append(np.column_stack([pts, np.full(len(pts), 3.0)]))
    if not rows:
        return np.zeros((0, 3))
    out = np.vstack(rows)
    if len(out) > 60000:
        out = out[:: int(np.ceil(len(out) / 60000))]
    return out
