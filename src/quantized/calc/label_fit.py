"""Point labels that fit (S18 A-6): the line-for-line twin of ``frontend/src/lib/labelFit.ts``.

A plain point label sits up and to the right of its point; on a stick spectrum the third
strongest line stood at the right edge and its label was cut off by the plot area, and "240"
was printed across the stem of 241. ONE rule shared with the canvas, pinned by
``tests/fixtures/wire/label_fit.json``; each side calls it with its OWN text metrics. Pure: no
matplotlib, no numpy. Units are whatever the caller measures in (device pixels); y grows DOWNWARD.

Rules:

* Each label is judged alone: which labels exist is the layout's (Top N by |y|, one per grid
  cell, the strongest first); labels crowding each other stay as they always were (Avoid
  overlaps places those).
* Three slots, in order: up and right of the point (where a plain label always sat), straight
  above it, then up and left. Above comes before left: a label left of its point can stand
  against the neighbour there and read as that point's.
* The first slot whose box is inside ``rect`` and crosses no stem wins. A stem is a vertical
  line from a point down to the bottom of ``rect``, kept ``pad`` clear.
* A label with no such slot is left out (``None``); the caller says how many.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass

from quantized.calc.label_placement import PlaceItem, Rect

__all__ = ["FitOpts", "fit_labels"]


@dataclass(frozen=True)
class FitOpts:
    gap: float
    pad: float


def _crosses_stem(box: Rect, stems: Sequence[tuple[float, float]], pad: float) -> bool:
    return any(box.left - pad < sx < box.right + pad and sy < box.bottom + pad for sx, sy in stems)


def fit_labels(
    items: Sequence[PlaceItem],
    rect: Rect,
    opts: FitOpts,
    stems: Sequence[tuple[float, float]] = (),
) -> list[tuple[float, float] | None]:
    """The ``(left, top)`` of each item's box, or ``None`` when no slot is free."""
    out: list[tuple[float, float] | None] = []
    for it in items:
        top = it.ay - opts.gap - it.h
        slot: tuple[float, float] | None = None
        # up-right, above, up-left
        for left in (it.ax + opts.gap, it.ax - it.w / 2.0, it.ax - opts.gap - it.w):
            box = Rect(left, top, left + it.w, top + it.h)
            inside = rect.left <= box.left and box.right <= rect.right
            inside = inside and rect.top <= box.top and box.bottom <= rect.bottom
            if not inside:
                continue
            if _crosses_stem(box, stems, opts.pad):
                continue
            slot = (left, top)
            break
        out.append(slot)
    return out
