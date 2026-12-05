"""A symbol whose centre lies on the frame is drawn WHOLE, as on the canvas.

The canvas paints a curve's symbols after clipping only the line, so a point at the axis limit
shows its full symbol over the frame (and so does Origin). Matplotlib clips a line and its symbols
by the same box, which cuts such a symbol in half. :func:`whole_at_frame` redraws a marker line in
two passes: the line as before, then the symbols alone through a clip box padded by the symbol's
own radius, for the points whose centre is inside the axes. A point outside the limits stays out
(the canvas draws none), and a line with its own ``markevery`` keeps it. Pure layer.
"""

from __future__ import annotations

import types
from typing import Any

import numpy as np

from quantized.calc.figure_edge_clear import register_edge_line

__all__ = ["whole_at_frame"]

#: Markers that are strokes, not symbols (error-bar caps): left clipped.
_STROKES = {"_", "|", 0, 1, "None", "none", "", " ", None}
_EPS = 0.75  # px: a point on the frame is inside


def whole_at_frame(line: Any) -> None:
    """Make ``line`` (a ``Line2D`` with symbols) draw edge symbols whole."""
    if line.get_marker() in _STROKES or line.get_markevery() is not None:
        return
    original = line.draw
    if line.axes is not None:
        register_edge_line(line.axes, line)

    def draw(renderer: Any) -> None:
        ax = line.axes
        marker_size = float(line.get_markersize() or 0)
        if ax is None or marker_size <= 0 or line.get_clip_box() is None or not line.get_visible():
            original(renderer)
            return
        from matplotlib.transforms import Bbox

        scale = line.figure.dpi / 72.0
        pad = (marker_size / 2.0 + float(line.get_markeredgewidth() or 0)) * scale + 1.0
        x0, y0, x1, y1 = ax.bbox.extents
        data = np.column_stack([line.get_xdata(orig=False), line.get_ydata(orig=False)])
        xy = line.get_transform().transform(data)
        inside = np.isfinite(xy).all(axis=1)
        inside &= (xy[:, 0] >= x0 - _EPS) & (xy[:, 0] <= x1 + _EPS)
        inside &= (xy[:, 1] >= y0 - _EPS) & (xy[:, 1] <= y1 + _EPS)
        marker, width, box = line.get_marker(), line.get_linewidth(), line.get_clip_box()
        try:
            line.set_marker("None")  # pass 1: the line, clipped as before
            original(renderer)
        finally:
            line.set_marker(marker)
        try:
            line.set_linewidth(0)  # pass 2: the symbols of the points inside, through a padded box
            line.set_markevery(inside)
            line.set_clip_box(Bbox.from_extents(x0 - pad, y0 - pad, x1 + pad, y1 + pad))
            original(renderer)
        finally:
            line.set_linewidth(width)
            line.set_markevery(None)
            line.set_clip_box(box)

    line.draw = types.MethodType(lambda _self, renderer: draw(renderer), line)
