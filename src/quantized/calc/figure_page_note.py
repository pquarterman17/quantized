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

__all__ = ["keep_on_page"]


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
