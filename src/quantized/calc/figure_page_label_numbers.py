"""Page labels clear every panel's tick numbers (the export half of one rule).

The screen's twin is ``clearOfNumbers`` (``frontend/src/lib/pageLabelNumbersEdit.ts``), pinned
with it by the ``numbers`` cases of ``tests/fixtures/wire/page_labels.json``. A label whose box touches a
tick number of ANY panel (its own or a neighbour's) moves to the nearest place that touches no tick
number and no axis title: over, under, left or right of what it touched, ``gap`` clear, whichever
moves it least (ties: up, down, left, right).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = ["clear_of_numbers", "tick_number_boxes"]

_Box = Sequence[float]  # (left, top, width, height), top-left origin


def _hit(x: float, y: float, w: float, h: float, b: _Box) -> bool:
    return x < b[0] + b[2] and b[0] < x + w and y < b[1] + b[3] and b[1] < y + h


def clear_of_numbers(
    x: float,
    y: float,
    w: float,
    h: float,
    gap: float,
    numbers: Sequence[_Box],
    avoid: Sequence[_Box] = (),
) -> tuple[float, float]:
    """The corner of a ``w`` by ``h`` label at ``(x, y)`` moved clear of every box in ``numbers``
    (and kept clear of ``avoid``, the axis titles); unchanged when it touches no number or no
    clear place exists."""
    touched = [n for n in numbers if _hit(x, y, w, h, n)]
    if not touched:
        return (x, y)
    candidates = [
        (x, min(n[1] for n in touched) - gap - h),
        (x, max(n[1] + n[3] for n in touched) + gap),
        (min(n[0] for n in touched) - gap - w, y),
        (max(n[0] + n[2] for n in touched) + gap, y),
    ]
    everything = [*numbers, *avoid]
    best = (x, y)
    best_move = float("inf")
    for cx, cy in candidates:
        if any(_hit(cx, cy, w, h, n) for n in everything):
            continue
        move = abs(cx - x) + abs(cy - y)
        if move < best_move:
            best, best_move = (cx, cy), move
    return best


def tick_number_boxes(fig: Any, renderer: Any) -> list[tuple[float, float, float, float]]:
    """The measured box of every tick number on ``fig``, in page fractions, top-left origin."""
    fig_w, fig_h = (float(v) for v in fig.get_size_inches())
    out: list[tuple[float, float, float, float]] = []
    for ax in fig.axes:
        for axis in (ax.xaxis, ax.yaxis):
            axis.get_tightbbox(renderer)  # lays the numbers out where they will be drawn
            for tick in axis._update_ticks():  # the ticks in view, as drawn
                for lab in (tick.label1, tick.label2):
                    if not lab.get_visible() or not lab.get_text().strip():
                        continue
                    b = lab.get_window_extent(renderer)
                    if b.width <= 0 or b.height <= 0:
                        continue
                    out.append(
                        (
                            b.x0 / fig.dpi / fig_w,
                            1.0 - b.y1 / fig.dpi / fig_h,
                            b.width / fig.dpi / fig_w,
                            b.height / fig.dpi / fig_h,
                        )
                    )
    return out
