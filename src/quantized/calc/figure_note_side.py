"""Which side of its point a data label stands on, in the exported figure.

A label is written right of its point. Near the right edge that ran through the frame line, or was
cut by the edge of the figure, where the canvas writes it left of the point. The rule is the
canvas' (``lib/annotationGeometry.ts``; shared cases ``tests/fixtures/wire/annotation_side.json``)
and is applied every time the note is placed, so it follows the final layout. Pure layer.
"""

from __future__ import annotations

import math
from typing import Any

from matplotlib.text import Text

__all__ = ["keep_label_inside", "label_left"]


def label_left(
    px: float, width: float, offset: float, page: float, frame: tuple[float, float] | None
) -> float:
    """The label's left edge for a point at ``px`` on a page ``page`` wide (``frame``: the axes'
    left and right edge, or None for a label the frame does not hold)."""
    bounds = [(0.0, page)]
    if frame is not None and frame[0] <= px <= frame[1]:
        bounds.insert(0, frame)
    for lo, hi in bounds:
        if px + offset + width <= hi:
            return px + offset
        if px - offset - width >= lo:
            return px - offset - width
    return max(0.0, min(px + offset, page - width))


def keep_label_inside(note: Any, *, dot: bool) -> None:
    """Give ``note`` (an ``Annotation`` with its text at an offset in points from a data point)
    its side by :func:`label_left`; ``dot``: it marks its point. A turned note is left alone."""
    if note.get_rotation():
        return
    place = note.update_positions
    x_pt, y_pt = note.xyann

    def update_positions(renderer: Any) -> None:
        note.xyann = (x_pt, y_pt)
        place(renderer)
        fig, frame = note.get_figure(root=True), note.axes.get_window_extent(renderer)
        box = Text.get_window_extent(note, renderer)
        k = renderer.points_to_pixels(1.0)
        if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y1)) or box.width <= 0:
            return
        left = label_left(
            box.x0 - x_pt * k, box.width, x_pt * k, fig.bbox.width,
            (frame.x0, frame.x1) if dot else None,
        )
        down = min(0.0, fig.bbox.height - box.y1) if box.y0 < fig.bbox.height else 0.0
        if left != box.x0 or down:
            note.xyann = (x_pt + (left - box.x0) / k, y_pt + down / k)
            place(renderer)

    note.update_positions = update_positions
    note.set_in_layout(False)  # as on the canvas: a label never makes the plot smaller
