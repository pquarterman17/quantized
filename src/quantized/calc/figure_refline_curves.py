"""Where a drawn curve passes, so a reference line's label can stand off it.

The canvas twin is ``noteCrossed`` (``frontend/src/lib/noteFace.ts``). A curve is every series
line and scatter of EVERY Y axis of the plot (reference lines are not); its markers count with
their size. Pure layer: matplotlib artists in, pixel rectangles tested.
"""

from __future__ import annotations

from typing import Any

import numpy as np

__all__ = ["Curves", "crosses", "curves_of"]

#: One group: its segments in window px as an (n, 2, 2) array, and the reach of its markers, px.
Curves = list[tuple[np.ndarray[Any, Any], float]]


def _shown(art: Any) -> bool:
    """Whether the real figure draws ``art``: the copy the export measures on hides its data and
    keeps what the real figure shows as ``_qz_shown`` (``calc.figure_probe``)."""
    return bool(getattr(art, "_qz_shown", art.get_visible()))


def curves_of(ax: Any, k: float) -> Curves:
    """The curves of ``ax``'s plot in window px (``k`` px per point): its own and those of the
    axes laid over the same frame (the right and further Y axes)."""
    where = ax.bbox.bounds
    out: Curves = []
    for twin in [a for a in ax.figure.axes if np.allclose(a.bbox.bounds, where)] or [ax]:
        out += _curves(twin, k)
    return out


def _curves(ax: Any, k: float) -> Curves:
    out: Curves = []
    for line in ax.lines:
        if str(line.get_gid() or "").startswith("refline") or not _shown(line):
            continue
        pts = np.asarray(line.get_transform().transform(line.get_xydata()), dtype=float)
        if len(pts) == 0:
            continue
        drawn = line.get_linestyle() not in ("None", "none", " ", "")
        marked = line.get_marker() not in (None, "None", "none", " ", "")
        reach = (line.get_markersize() * k / 2) if marked else 0.0
        reach = max(reach, line.get_linewidth() * k / 2 if drawn else 0.0)
        ends = (pts[:-1], pts[1:]) if drawn and len(pts) > 1 else (pts, pts)
        segs = np.stack(ends, axis=1)
        out.append((segs, reach))
    for coll in ax.collections:
        if not _shown(coll) or not hasattr(coll, "get_offsets"):
            continue
        off = np.asarray(coll.get_offset_transform().transform(coll.get_offsets()), dtype=float)
        if off.ndim != 2 or len(off) == 0:
            continue
        sizes = np.asarray(coll.get_sizes() if hasattr(coll, "get_sizes") else [], dtype=float)
        radius = float(np.sqrt(sizes.max()) / 2 * k) if sizes.size else 0.0
        out.append((np.stack([off, off], axis=1), radius))
    return out


def crosses(curves: Curves, x0: float, y0: float, x1: float, y1: float) -> bool:
    """Whether any curve (or marker) passes through the rectangle (window px, ``x0 < x1``)."""
    for segs, reach in curves:
        lo_x, lo_y, hi_x, hi_y = x0 - reach, y0 - reach, x1 + reach, y1 + reach
        p, q = segs[:, 0, :], segs[:, 1, :]
        near = ~((np.maximum(p[:, 0], q[:, 0]) < lo_x) | (np.minimum(p[:, 0], q[:, 0]) > hi_x)
                 | (np.maximum(p[:, 1], q[:, 1]) < lo_y) | (np.minimum(p[:, 1], q[:, 1]) > hi_y))
        if not near.any():
            continue
        p, q = p[near], q[near]
        d = q - p
        t0, t1 = np.zeros(len(p)), np.ones(len(p))
        ok = np.ones(len(p), dtype=bool)
        with np.errstate(divide="ignore", invalid="ignore"):
            for axis_, lo, hi in ((0, lo_x, hi_x), (1, lo_y, hi_y)):
                for num, den in ((p[:, axis_] - lo, -d[:, axis_]), (hi - p[:, axis_], d[:, axis_])):
                    zero = den == 0
                    ok &= ~(zero & (num < 0))
                    r = np.where(zero, 0.0, num / np.where(zero, 1.0, den))
                    t0 = np.where(~zero & (den < 0), np.maximum(t0, r), t0)
                    t1 = np.where(~zero & (den > 0), np.minimum(t1, r), t1)
        if bool(np.any(ok & (t0 <= t1))):
            return True
    return False
