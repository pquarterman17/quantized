"""How many data POINTS a box covers (pure layer: numpy and matplotlib transforms only).

``figure_ink_hits.marker_hits`` counts SERIES a box touches, so a plot with one scatter series
cannot tell a box over three points from a box over three hundred. A table that has to move
off a note uses this count to choose the place that hides fewest points. Boxes are display
pixels (y up). Reads the (probe) figure, draws nothing.
"""

from __future__ import annotations

from typing import Any

import numpy as np

__all__ = ["point_hits"]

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
