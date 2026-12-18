"""Place a GENERATED fit label where it covers the fewest data points at the export's own size.

The screen places the label in data coordinates for a plot of its own size. At a small export
(3.5 in) the same text takes a larger share of the axes, so the screen's spot can lie on the peak.
The wire marks a generated label that is still where the screen put it (``fit_label``); here, with
the real text extents and the real curves, the label is set again: its text one term per line when
that covers less, and the least covered of the four corners and a grid of other spots. Another
note, table or layer is never a spot. A user's own text, a dragged label and an Origin note carry
no mark and are not touched. Pure layer: reads and moves the given note.
"""

from __future__ import annotations

import math
from typing import Any

from matplotlib.transforms import Bbox

from quantized.calc.figure_note_hits import note_hits
from quantized.calc.figure_page_note import _AXES_SHARE, _MIN_PT, _SHARE
from quantized.calc.figure_point_hits import ink_samples

__all__ = ["mark_fit_label", "place_fit_label", "place_marked_fit_labels"]

_MARK = "_qz_fit_label"
_MIN_LABEL_PT = 6.0  # a generated label is scaled with the figure no further than this
_SEP = ";  "  # between the terms of one line of a generated label (fitAnnotationText.ts)
_INSET = 0.03  # of the axes
_GRID = 12


def _one_term_per_line(text: str) -> str:
    return "\n".join(part for line in text.split("\n") for part in line.split(_SEP))


def _size_and_extent(
    fig: Any, note: Any, base_pt: float, axes_w: float,
) -> tuple[float, float, float]:
    """The font size the export gives ``note`` (as ``fit_note_to_figure`` shrinks a generated
    note) and the text's pixel width and height at it."""
    rend = fig.canvas.get_renderer()
    note.set_fontsize(base_pt)
    box = note.get_window_extent(rend)
    room = min(_SHARE * fig.bbox.width, _AXES_SHARE * axes_w)
    size = base_pt
    if box.width > room > 0:
        size = max(_MIN_PT, base_pt * room / box.width)
        note.set_fontsize(size)
        box = note.get_window_extent(rend)
    return size, float(box.width), float(box.height)


def _spots(
    x0: float, y0: float, x1: float, y1: float, w: float, h: float,
) -> list[tuple[str, float, float]]:
    """(anchor, x, y) candidates, display px: the four corners, then a grid of top-left anchors."""
    px, py = _INSET * (x1 - x0), _INSET * (y1 - y0)
    out = [
        ("tr", x1 - px, y1 - py), ("tl", x0 + px, y1 - py),
        ("br", x1 - px, y0 + py), ("bl", x0 + px, y0 + py),
    ]
    span_x, span_y = (x1 - x0) - 2 * px - w, (y1 - y0) - 2 * py - h
    if span_x > 0 and span_y > 0:
        for j in range(_GRID + 1):
            for i in range(_GRID, -1, -1):
                out.append(("tl", x0 + px + span_x * i / _GRID, y1 - py - span_y * j / _GRID))
    return out


def _box(anchor: str, x: float, y: float, w: float, h: float) -> tuple[float, float, float, float]:
    left = x - w if anchor in ("tr", "br") else x
    bottom = y - h if anchor in ("tr", "tl") else y
    return left, bottom, left + w, bottom + h


def mark_fit_label(note: Any, base_pt: float, ref_width_in: float) -> None:
    """Remember that ``note`` is a generated fit label (its own size ``base_pt``, on a page
    ``ref_width_in`` wide): it is placed once the figure's layout is final."""
    setattr(note, _MARK, (float(base_pt), float(ref_width_in)))


def place_marked_fit_labels(ax: Any) -> None:
    """Place every marked note of ``ax`` (see :func:`place_fit_label`); each is placed once."""
    for note in list(ax.texts):
        mark = getattr(note, _MARK, None)
        if mark is not None:
            delattr(note, _MARK)
            base_pt, ref_in = mark
            # The generated label scales with the page, as a figure's text does when it is made
            # smaller (never above its own size, never below 6 pt): at 3.5 in it no longer reaches
            # the peak.
            scale = min(1.0, ax.figure.get_figwidth() / ref_in) if ref_in > 0 else 1.0
            size = max(_MIN_LABEL_PT, base_pt * scale) if scale < 1 else base_pt
            place_fit_label(ax.figure, ax, note, size)


def place_fit_label(fig: Any, ax: Any, note: Any, base_pt: float) -> None:
    """Set the generated label ``note`` again for this figure (see the module doc)."""
    ax.get_xlim()  # settle the lazy autoscale: the curves' pixels are final from here
    ax.get_ylim()
    note.set_in_layout(False)  # the label never moves the axes, wherever it ends up
    fig.canvas.draw()  # runs the layout engine: the axes sit where the file will have them
    rend = fig.canvas.get_renderer()
    axbb = ax.get_window_extent(rend)
    if axbb.width <= 0 or axbb.height <= 0:
        return
    text0 = str(note.get_text())
    flat = _one_term_per_line(text0)
    texts = [text0] if flat == text0 else [text0, flat]
    ink = ink_samples(fig, ax)  # (n, 3): display x, y and weight
    best: tuple[tuple[int, float, int, int], str, str, float, float, float] | None = None
    try:
        for k, cand in enumerate(texts):
            note.set_text(cand)
            size, w, h = _size_and_extent(fig, note, base_pt, float(axbb.width))
            for order, (anchor, sx, sy) in enumerate(
                _spots(axbb.x0, axbb.y0, axbb.x1, axbb.y1, w, h)
            ):
                left, bottom, right, top = _box(anchor, sx, sy, w, h)
                if left < axbb.x0 or right > axbb.x1 or bottom < axbb.y0 or top > axbb.y1:
                    continue
                note.set_visible(False)  # the note is not an obstacle to itself
                try:
                    over = int(note_hits(fig, Bbox.from_extents(left, bottom, right, top)) > 0)
                finally:
                    note.set_visible(True)
                covered = 0.0
                if len(ink):
                    inside = (
                        (ink[:, 0] >= left) & (ink[:, 0] <= right)
                        & (ink[:, 1] >= bottom) & (ink[:, 1] <= top)
                    )
                    covered = float(ink[inside, 2].sum())
                key = (over, covered, k, order)
                if best is None or key < best[0]:
                    best = (key, cand, anchor, sx, sy, size)
    finally:
        note.set_visible(True)
    if best is None:
        note.set_text(text0)
        return
    _key, cand, anchor, sx, sy, size = best
    xd, yd = ax.transData.inverted().transform((sx, sy))
    if not (math.isfinite(xd) and math.isfinite(yd)):
        note.set_text(text0)
        return
    note.set_text(cand)
    note.set_fontsize(size)
    note.xy = (float(xd), float(yd))
    note.set_ha("right" if anchor in ("tr", "br") else "left")
    note.set_va("top" if anchor in ("tr", "tl") else "bottom")
    note.xyann = (0.0, 0.0)
