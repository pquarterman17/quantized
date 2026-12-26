"""Keep an imported note on its PAGE (F-1212): fixed text must never be cut at the page edge.

A note Origin keeps outside its frame (a caption under the axis, an axis title typed as text) stands
where Origin put it. With the text FIXED (``figure_origin_text``) a small export holds the same
points in a smaller page, so such a note can reach past the page edge and be cut. After the page is
drawn, a note whose box crosses the page edge is moved back inside it; one still too big for the
room it has, or now over a tick number, an axis title or another note, is drawn smaller, never
under ``MIN_SCALE`` of its size. Drawing only.

Pure layer: mutates the given figure's notes.
"""

from __future__ import annotations

import math
from typing import Any

from matplotlib.transforms import Bbox

from quantized.calc.figure_reduction import least_share

__all__ = ["MIN_SCALE", "keep_notes_on_page"]

#: The smallest share of its size a note is drawn at to stay on the page (the title fit's floor).
MIN_SCALE = 0.6
_GAP_PT = 1.0
_STEPS = 6


def _others(fig: Any, note: Any, renderer: Any) -> list[Bbox]:
    """The boxes a moved note must not land on: each axis' tick numbers and title (its tight box:
    reading the tick labels one by one would create ticks the draw then repeats) and the other
    notes."""
    out: list[Bbox] = []
    for other in fig.axes:
        for axis in (other.xaxis, other.yaxis):
            box = axis.get_tightbbox(renderer)
            if box is not None and box.width > 0 and box.height > 0:
                out.append(box)
        out += [
            t.get_window_extent(renderer)
            for t in other.texts
            if t is not note and t.get_visible() and str(t.get_text()).strip()
        ]
    return out


def _inside(box: Bbox, page: Bbox) -> bool:
    return bool(
        box.x0 >= page.x0 - 0.01
        and box.y0 >= page.y0 - 0.01
        and box.x1 <= page.x1 + 0.01
        and box.y1 <= page.y1 + 0.01
    )


def _shift(box: Bbox, page: Bbox) -> tuple[float, float]:
    """How far ``box`` moves (px, y up) to stand in ``page``; its start wins when it is longer."""
    dx = page.x1 - box.x1 if box.x1 > page.x1 else 0.0
    dy = page.y1 - box.y1 if box.y1 > page.y1 else 0.0
    dx = page.x0 - box.x0 if box.x0 + dx < page.x0 else dx
    dy = page.y0 - box.y0 if box.y0 + dy < page.y0 else dy
    return dx, dy


def _clear(box: Bbox, others: list[Bbox], gap: float) -> bool:
    return not any(
        box.x0 < o.x1 + gap and o.x0 < box.x1 + gap and box.y0 < o.y1 + gap and o.y0 < box.y1 + gap
        for o in others
    )


def keep_notes_on_page(fig: Any) -> int:
    """Move every note of ``fig`` that crosses the page edge back inside it, smaller where it is
    over another text then. Returns how many notes changed."""
    renderer = fig.canvas.get_renderer()
    page = Bbox.from_bounds(0.0, 0.0, float(fig.bbox.width), float(fig.bbox.height))
    px_per_pt = fig.dpi / 72.0
    gap = _GAP_PT * px_per_pt
    changed = 0
    for ax in fig.axes:
        for note in ax.texts:
            if not note.get_visible() or not str(note.get_text()).strip():
                continue
            if not getattr(note, "_qz_corner", False):  # an imported note (figure_note_frame)
                continue
            box = note.get_window_extent(renderer)
            if not all(math.isfinite(v) for v in (box.x0, box.x1, box.y0, box.y1)):
                continue
            if _inside(box, page):
                continue
            size = float(note.get_fontsize())
            others = _others(fig, note, renderer)
            least = least_share(fig, size, MIN_SCALE)
            for step in range(_STEPS + 1):
                k = 1.0 - step * (1.0 - least) / _STEPS
                note.set_fontsize(size * k)
                box = note.get_window_extent(renderer)
                dx, dy = _shift(box, page)
                x0, y0 = note.xyann
                note.xyann = (x0 + dx / px_per_pt, y0 + dy / px_per_pt)
                box = note.get_window_extent(renderer)
                if _inside(box, page) and _clear(box, others, gap):
                    break
                note.xyann = (x0, y0)  # try the next size from where Origin put it
            else:  # never clear at the floor: the least overlap is the page edge's, so stay on it
                note.set_fontsize(size * least)
                box = note.get_window_extent(renderer)
                dx, dy = _shift(box, page)
                x0, y0 = note.xyann
                note.xyann = (x0 + dx / px_per_pt, y0 + dy / px_per_pt)
            changed += 1
    return changed
