"""The labels of reference lines the user gave no place, in the exported figure.

The canvas writes them beside their line at the top of the plot (``lib/refLabelRows.ts``); the
export drew the lines only, so the (hkl) of a phase was lost. Same rule here, applied each time the
figure is drawn, so it follows the final layout. Shared cases:
``tests/fixtures/wire/refline_label_rows.json``. Pure layer.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from functools import partial
from typing import Any, TypeVar

from matplotlib.text import Text

from quantized.calc.figure_refline_box import (
    PAD_EM,
    ROW_GAP_PT,
    inward_reach_pt,
    label_boxes,
    offset_pt,
    refresh_halo,
)
from quantized.calc.figure_refline_curves import crosses, curves_of
from quantized.calc.figure_refline_look import draw_ref_label, label_spec

__all__ = ["MAX_ROWS", "default_label", "first_free", "label_rows", "stand_in_rows"]

#: Rows of top labels tried before a label stays on the data.
MAX_ROWS = 4

S = TypeVar("S")
R = TypeVar("R")


def first_free(
    sides: Sequence[S], rows: Sequence[R], free: Callable[[S, R], bool]
) -> tuple[S, R] | None:
    """The first ``(side, row)`` that is ``free``, in the order every reference-line label tries:
    the first row on each side in turn (the preferred side first), then the next row, and so on;
    ``None`` when none is. Vertical labels try both sides of their line in rows down from the top
    (:func:`label_rows`); horizontal ones both ends of the plot, above and then below their line
    (``calc.figure_refline_flat``). The canvas twin is ``firstFree`` (``lib/refLabelRows.ts``)."""
    return next(((a, r) for r in rows for a in sides if free(a, r)), None)


def label_rows(
    lines: Sequence[tuple[float, float]],
    frame: tuple[float, float],
    gap: float,
    hits: Callable[[int, float, int], bool] | None = None,
) -> list[tuple[float, int]]:
    """``(left edge, row)`` per ``(x of the line, text width)``, in drawing order: right of the
    line, left of it where the frame or a neighbour's line is in the way on the right only, one
    row lower when the place is taken. ``hits(index, left, row)`` says a place lies on data: the
    label then tries, in this order, the same row on the other side of its line, the next row on
    the preferred side, the next row on the other side, and so on to ``MAX_ROWS``; with no free
    place it stands where it would have without ``hits`` (over the data, on its halo)."""

    def inside(a: float, width: float) -> bool:
        return a >= frame[0] and a + width <= frame[1]

    def crossed(a: float, width: float) -> bool:
        return any(a < other < a + width for other, _ in lines)

    rows: list[list[tuple[float, float]]] = []

    def taken(row: int, left: float, width: float) -> bool:
        return row < len(rows) and any(
            left < b + gap and a < left + width + gap for a, b in rows[row]
        )

    out: list[tuple[float, int]] = []
    for index, (x, width) in enumerate(lines):
        right, left = x + gap, x - gap - width
        flip = inside(left, width) and (
            not inside(right, width) or (crossed(right, width) and not crossed(left, width))
        )
        near, far = (left, right) if flip else (right, left)
        row = 0
        while taken(row, near, width):
            row += 1
        spot = (near, row)
        if hits is not None:
            sides = [near] + ([far] if far != near else [])
            blocked = hits

            def free(
                a: float, r: int, i: int = index, w: float = width,
                on_data: Callable[[int, float, int], bool] = blocked,
            ) -> bool:
                return (inside(a, w) and not crossed(a, w) and not taken(r, a, w)
                        and not on_data(i, a, r))

            spot = first_free(sides, range(MAX_ROWS), free) or spot
        while len(rows) <= spot[1]:
            rows.append([])
        rows[spot[1]].append((spot[0], spot[0] + width))
        out.append(spot)
    return out


def default_label(
    ax: Any, rl: Mapping[str, Any], value: float, color: str, fontsize: float
) -> tuple[Any, bool]:
    """``(label, whether its line stands upright on the page)`` for a line whose label has no place
    of its own. On a turned figure (``calc.figure_orient``) an X line lies flat and a Y line
    stands, and the label follows the line as it is drawn."""
    real = getattr(ax, "real", None)
    upright = (rl["axis"] == "x") is (real is None)
    drawn = {**rl, "axis": "x" if upright else "y"}
    return draw_ref_label(real or ax, drawn, value, color, fontsize, follow_ticks=False), upright


def stand_in_rows(notes: Sequence[Any], placed: Sequence[Any] = ()) -> None:
    """Place ``notes`` (each an ``Annotation`` of the top of its vertical line) by
    :func:`label_rows`, every time the figure is drawn: the first row below the tick marks, each
    next row one halo lower, and off the drawn curves and off ``placed`` (the labels whose place the
    user chose, which stay) where a free place exists."""
    if not notes:
        return
    sp = label_spec("x")
    memo: dict[str, Any] = {}

    def plan(renderer: Any) -> tuple[list[tuple[float, int]], list[tuple[float, float]], float]:
        ax, k = notes[0].axes, renderer.points_to_pixels(1.0)
        boxes = [Text.get_window_extent(n, renderer) for n in notes]
        across = ax.get_xaxis_transform()
        fs = notes[0].get_fontsize()
        pad = PAD_EM * fs * k
        lines = [
            (float(across.transform(n.xy)[0]), b.width + 2 * pad)
            for n, b in zip(notes, boxes, strict=True)
        ]
        frame = ax.get_window_extent(renderer)
        reach = inward_reach_pt(ax, sp["tick"])
        kept = label_boxes(placed, renderer)
        key = (tuple(lines), tuple(b.bounds for b in kept), frame.bounds, reach, k, fs,
               ax.get_xlim(), ax.get_ylim(), len(ax.lines), len(ax.collections))
        if memo.get("key") == key:
            out: tuple[list[tuple[float, int]], list[tuple[float, float]], float] = memo["out"]
            return out
        gap_pt = abs(sp["dx"]) * 0.75
        inset = gap_pt * k / 2  # the box stays off the frame line itself
        _, first = offset_pt(sp, fs, reach)
        height = max(b.height for b in boxes)
        pitch = height / k + 2 * PAD_EM * fs + ROW_GAP_PT
        curves = curves_of(ax, k)

        def hits(i: int, left: float, row: int) -> bool:
            top = frame.y1 + (first - row * pitch + PAD_EM * fs) * k
            bottom = top - height - 2 * pad
            if bottom < frame.y0:
                return True  # no room for this row inside the plot
            right = left + lines[i][1]
            if any(b.x0 < right and left < b.x1 and b.y0 < top and bottom < b.y1 for b in kept):
                return True
            return crosses(curves, left, bottom, right, top)

        spots = label_rows(
            lines, (frame.x0 + inset, frame.x1 - inset), gap_pt * k,
            hits if curves or kept else None,
        )
        memo["key"], memo["out"] = key, (spots, lines, pitch)
        return spots, lines, pitch

    def settle(index: int, place: Any, renderer: Any) -> None:
        note, k = notes[index], renderer.points_to_pixels(1.0)
        spots, lines, pitch = plan(renderer)
        left, row = spots[index]
        pad = PAD_EM * note.get_fontsize() * k
        _, first = offset_pt(sp, note.get_fontsize(), inward_reach_pt(note.axes, sp["tick"]))
        note.xyann = ((left + pad - lines[index][0]) / k, first - row * pitch)
        refresh_halo(note)
        place(renderer)

    for i, note in enumerate(notes):
        note.update_positions = partial(settle, i, note.update_positions)
        note.set_in_layout(False)  # as on the canvas: a label never makes the plot smaller
