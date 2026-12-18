"""Keep a note pinned to the PAGE whole inside the exported figure.

A page note stands at a fraction of the page on screen and in the file, but its text takes a
larger share of a small figure than of a big window, so a note in the bottom margin could lose its
lower half to the edge of the file. A note whose anchor point is on the page is moved by as much as
its text reaches over the edge (and no further than the opposite edge); a note that fits, and one
whose anchor is off the page, stay where they are. Pure layer.
"""

from __future__ import annotations

import math
from typing import Any

__all__ = ["fit_note_to_figure", "keep_on_page"]

_MIN_PT = 5.0  # a note is shrunk no further than this to fit the page
_SHARE = 0.96  # of the page width a shrunk note may take
_AXES_SHARE = 0.62  # of the axes width a note of no size of its own may take


def _shift(lo: float, hi: float, size: float) -> float:
    """How far a span ``lo..hi`` moves to stand in ``0..size``: its start wins when it is longer."""
    move = min(0.0, size - hi)
    return max(move, -lo) if lo + move < 0 else move


def keep_on_page(fig: Any, note: Any, x: float, y: float) -> None:
    """Move ``note`` (an ``Annotation`` at figure fraction ``x``, ``y``) back inside ``fig``."""
    if not (0.0 <= x <= 1.0 and 0.0 <= y <= 1.0):
        return
    box = note.get_window_extent(fig.canvas.get_renderer())
    w, h = fig.bbox.width, fig.bbox.height
    if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y0, box.y1)) or box.width <= 0:
        return
    dx, dy = _shift(box.x0, box.x1, w), _shift(box.y0, box.y1, h)
    if dx or dy:
        note.xy = (x + dx / w, y + dy / h)


def fit_note_to_figure(fig: Any, note: Any, *, own_size: bool = True) -> None:
    """A note anchored in the data that reaches past the page (a long fit result on a 3.5 in
    figure): its text is made smaller until it fits the page width (not below
    :data:`_MIN_PT`), then moved back inside the page. It is also taken out of the axes layout,
    so the plot is not squeezed to make room for it. A note that fits is not touched. A note
    with no size of its own (``own_size`` false: a generated fit result) is also kept to
    :data:`_AXES_SHARE` of the axes width, so it does not cover the plot of a small figure."""
    rend = fig.canvas.get_renderer()
    box = note.get_window_extent(rend)
    w, h = fig.bbox.width, fig.bbox.height
    if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y0, box.y1)) or box.width <= 0:
        return
    inside = box.x0 >= 0 and box.x1 <= w and box.y0 >= 0 and box.y1 <= h
    room = _SHARE * w
    if not own_size and note.axes is not None:
        room = min(room, _AXES_SHARE * note.axes.get_window_extent(rend).width)
    if inside and box.width <= room:
        return
    size = float(note.get_fontsize())
    if box.width > room:
        note.set_fontsize(max(_MIN_PT, size * room / box.width))
        box = note.get_window_extent(rend)
    dx, dy = _shift(box.x0, box.x1, w), _shift(box.y0, box.y1, h)
    if dx or dy:
        x, y = note.xyann
        pt = 72.0 / fig.dpi
        note.xyann = (x + dx * pt, y + dy * pt)
    note.set_in_layout(False)
