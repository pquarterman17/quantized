"""Where an app-placed legend may stand on an x-break row, and what it must keep clear of.

``figure_legend_fit._fit_app_placed`` moves the legend of an x-break row (drawn at the best
corner of its last segment) when a curve, a symbol or a layer is under its names: to the first
corner of any segment of the row that touches nothing. These are its measures. Pure layer:
matplotlib objects in, numbers out (display pixels, y up).
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from matplotlib.figure import Figure
from matplotlib.legend import Legend
from matplotlib.path import Path
from matplotlib.transforms import Bbox

from quantized.calc.figure_ink_hits import marker_hits

__all__ = ["ANCHORS", "at_op", "line_hits", "name_hits", "row_frame"]

# a legend corner as a point in its host's axes, a little inside the frame
ANCHORS = {
    "upper right": (0.98, 0.98), "upper left": (0.02, 0.98), "lower right": (0.98, 0.02),
    "lower left": (0.02, 0.02), "upper center": (0.5, 0.98), "lower center": (0.5, 0.02),
}


def line_hits(fig: Figure, bb: Any) -> int:
    """How many drawn lines of ANY length (two points up) pass through ``bb``: an x-break
    segment of a short series has only a few, and a curve through a legend name is as bad on it."""
    box = Bbox.from_extents(bb.x0, bb.y0, bb.x1, bb.y1)
    n = 0
    for ax in fig.axes:
        for ln in ax.lines:
            if not getattr(ln, "_qz_shown", ln.get_visible()):
                continue
            if ln.get_linestyle() in ("None", "", " "):
                continue
            pts = np.asarray(ln.get_transform().transform(np.ma.filled(ln.get_xydata(), np.nan)))
            ok = np.isfinite(pts).all(axis=1)
            n += bool(ok.sum() >= 2 and Path(pts[ok]).intersects_bbox(box, filled=False))
    return n


def name_hits(fig: Figure, leg: Legend) -> int:
    """Curves and symbols under the legend's NAMES (its frame and handles may touch one)."""
    rend = fig.canvas.get_renderer()  # type: ignore[attr-defined]
    return sum(
        line_hits(fig, t.get_window_extent(rend)) + marker_hits(fig, t.get_window_extent(rend))
        for t in leg.get_texts()
    )


def row_frame(fig: Figure, hi: int, row: Any, rend: Any) -> Any:
    """Where a legend anchored in segment ``hi`` may reach: the whole row's frame (a narrowed
    segment is narrower than its legend), else its own axes'."""
    own = fig.axes[hi].get_window_extent(rend)
    if not row:
        return own
    boxes = [a.get_window_extent(rend) for a in row]
    return Bbox.from_extents(min(b.x0 for b in boxes), own.y0, max(b.x1 for b in boxes), own.y1)


def at_op(ai: int, hi: int, loc: str) -> Callable[[Figure], None]:
    """An operation putting axes ``ai``'s legend at corner ``loc`` of axes ``hi``."""

    def op(fig: Figure) -> None:
        leg = fig.axes[ai].get_legend()
        assert leg is not None
        leg.set_loc(loc)  # type: ignore[arg-type]
        leg.set_bbox_to_anchor(ANCHORS[loc], transform=fig.axes[hi].transAxes)

    return op
