"""What an imported legend or note lies on besides curves: symbols and tick marks.

``figure_legend_fit.curve_hits`` sees only lines that are drawn as lines; a plot of symbols alone
(Origin's scatter) has none, so its legend sat on the data with no face. These two counts, with
``curve_hits``, are the rule for the paper face of an imported legend or note (the export twin of
``lib/noteFace.ts``): data under the box, or a tick mark or a tick label across it. Boxes are
display pixels (y up). Pure layer: reads the (probe) figure, draws nothing.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from matplotlib.transforms import Bbox

__all__ = ["marker_hits", "tick_box", "tick_hits", "ticks_under"]

_NONE = (None, "None", "none", "", " ", "nothing")
# the tick markers of matplotlib: TICKLEFT, TICKRIGHT, TICKUP, TICKDOWN -> the way the tick points
_TICK_DIR = {0: (-1.0, 0.0), 1: (1.0, 0.0), 2: (0.0, 1.0), 3: (0.0, -1.0)}


def marker_hits(fig: Any, bb: Any) -> int:
    """How many symbol series (a line with a marker, shown) have a symbol touching the box."""
    n = 0
    for ax in fig.axes:
        for ln in ax.lines:
            if ln.get_marker() in _NONE or not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            xy = np.ma.filled(ln.get_xydata(), np.nan)
            if not len(xy):
                continue
            pts = np.asarray(ln.get_transform().transform(xy))
            ok = np.isfinite(pts).all(axis=1)
            size = 0.5 * float(ln.get_markersize()) + float(ln.get_markeredgewidth())
            r = size * fig.dpi / 72.0
            n += bool(
                (
                    ok
                    & (pts[:, 0] > bb.x0 - r)
                    & (pts[:, 0] < bb.x1 + r)
                    & (pts[:, 1] > bb.y0 - r)
                    & (pts[:, 1] < bb.y1 + r)
                ).any()
            )
    return n + scatter_hits(fig, bb)


def scatter_hits(fig: Any, bb: Any) -> int:
    """How many scatter collections (colour-by, size-by, row states; shown) have a symbol touching
    the box. A legend over such a point reads on a face, as over a line's symbol."""
    n = 0
    for ax in fig.axes:
        for sc in ax.collections:
            if not hasattr(sc, "get_sizes") or not getattr(sc, "_qz_shown", sc.get_visible()):
                continue
            off: Any = np.ma.filled(np.ma.asarray(sc.get_offsets(), dtype=float), np.nan)
            if not len(off):
                continue
            pts = np.asarray(sc.get_offset_transform().transform(off))
            sizes = np.asarray(sc.get_sizes(), dtype=float)
            widths = np.asarray(sc.get_linewidths(), dtype=float)
            half = float(np.sqrt(max(sizes.max(), 0.0))) / 2.0 if sizes.size else 0.0
            r = (half + (float(widths.max()) / 2.0 if widths.size else 0.0)) * fig.dpi / 72.0
            n += bool(
                (
                    np.isfinite(pts).all(axis=1)
                    & (pts[:, 0] > bb.x0 - r)
                    & (pts[:, 0] < bb.x1 + r)
                    & (pts[:, 1] > bb.y0 - r)
                    & (pts[:, 1] < bb.y1 + r)
                ).any()
            )
    return n


def tick_box(ln: Any, dpi: float) -> Bbox | None:
    xy = np.asarray(ln.get_xydata(), dtype=float)
    if not len(xy) or not ln.get_visible():
        return None
    p = np.asarray(ln.get_transform().transform(xy[:1]))[0]
    d = _TICK_DIR.get(ln.get_marker()) if isinstance(ln.get_marker(), int) else None
    if d is None or not np.isfinite(p).all():
        return None
    length = float(ln.get_markersize()) * dpi / 72.0
    half = max(float(ln.get_markeredgewidth()), 0.5) * dpi / 144.0
    x1, y1 = p[0] + d[0] * length, p[1] + d[1] * length
    return Bbox.from_extents(
        min(p[0], x1) - half, min(p[1], y1) - half, max(p[0], x1) + half, max(p[1], y1) + half
    )


def tick_hits(fig: Any, bb: Any) -> int:
    """How many tick marks and tick labels cross the box ``bb`` (ticks off their axis' view are
    not drawn and not counted)."""
    rend = fig.canvas.get_renderer()
    box = Bbox.from_extents(bb.x0, bb.y0, bb.x1, bb.y1)
    n = 0
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        view = ax.get_window_extent(rend).expanded(1.0, 1.0).padded(1.5)
        for axis in (ax.xaxis, ax.yaxis):
            for minor in (False, True):
                for ln in axis.get_ticklines(minor=minor):
                    t = tick_box(ln, fig.dpi)
                    if t is not None and view.overlaps(t) and box.overlaps(t):
                        n += 1
            for lab in axis.get_ticklabels():
                if lab.get_visible() and lab.get_text().strip():
                    ext = lab.get_window_extent(rend)
                    if view.padded(ext.width + ext.height).overlaps(ext) and box.overlaps(ext):
                        n += 1
    return n


def ticks_under(fig: Any, bb: Any, rend: Any) -> list[Any]:
    """The tick marks and tick labels (artists) that cross the box ``bb``: what a paper halo or face
    over that box must not hide, so the caller draws them again over it. ``rend``: the renderer
    that is drawing."""
    box = Bbox.from_extents(bb.x0, bb.y0, bb.x1, bb.y1)
    out: list[Any] = []
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        view = ax.get_window_extent(rend).expanded(1.0, 1.0).padded(1.5)
        for axis in (ax.xaxis, ax.yaxis):
            for minor in (False, True):
                for ln in axis.get_ticklines(minor=minor):
                    t = tick_box(ln, fig.dpi)
                    if t is not None and view.overlaps(t) and box.overlaps(t):
                        out.append(ln)
            for lab in axis.get_ticklabels():
                if not (lab.get_visible() and lab.get_text().strip()):
                    continue
                if box.overlaps(lab.get_window_extent(rend)):
                    out.append(lab)
    return out
