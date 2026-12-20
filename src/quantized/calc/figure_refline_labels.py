"""The labels of reference lines the user gave no place, in the exported figure.

The canvas writes them beside their line at the top of the plot (``lib/refLabelRows.ts``); the
export drew the lines only, so the (hkl) of a phase was lost. Same rule here, applied each time the
figure is drawn, so it follows the final layout. Shared cases:
``tests/fixtures/wire/refline_label_rows.json``. Pure layer.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from functools import partial
from typing import Any

from matplotlib.text import Text

from quantized.calc.figure_refline_box import (
    PAD_EM,
    ROW_GAP_PT,
    inward_reach_pt,
    offset_pt,
    refresh_backing,
)
from quantized.calc.figure_refline_look import draw_ref_label, label_spec

__all__ = ["default_label", "label_rows", "stand_in_rows"]


def label_rows(
    lines: Sequence[tuple[float, float]], frame: tuple[float, float], gap: float
) -> list[tuple[float, int]]:
    """``(left edge, row)`` per ``(x of the line, text width)``, in drawing order: right of the
    line, left of it where the frame or a neighbour's line is in the way on the right only, one
    row lower when the place is taken."""

    def inside(a: float, width: float) -> bool:
        return a >= frame[0] and a + width <= frame[1]

    def crossed(a: float, width: float) -> bool:
        return any(a < other < a + width for other, _ in lines)

    rows: list[list[tuple[float, float]]] = []
    out: list[tuple[float, int]] = []
    for x, width in lines:
        right, left = x + gap, x - gap - width
        flip = inside(left, width) and (
            not inside(right, width) or (crossed(right, width) and not crossed(left, width))
        )
        left = left if flip else right
        row = 0
        while row < len(rows) and any(
            left < b + gap and a < left + width + gap for a, b in rows[row]
        ):
            row += 1
        if row == len(rows):
            rows.append([])
        rows[row].append((left, left + width))
        out.append((left, row))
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


def stand_in_rows(notes: Sequence[Any]) -> None:
    """Place ``notes`` (each an ``Annotation`` of the top of its vertical line) by
    :func:`label_rows`, every time the figure is drawn: the first row below the tick marks, each
    next row one backing lower."""
    if not notes:
        return
    sp = label_spec("x")

    def settle(index: int, place: Any, renderer: Any) -> None:
        note, k = notes[index], renderer.points_to_pixels(1.0)
        pad = PAD_EM * note.get_fontsize() * k
        across = note.axes.get_xaxis_transform()
        boxes = [Text.get_window_extent(n, renderer) for n in notes]
        xs = [float(across.transform(n.xy)[0]) for n in notes]
        lines = [(x, b.width + 2 * pad) for x, b in zip(xs, boxes, strict=True)]
        frame = note.axes.get_window_extent(renderer)
        gap_pt = abs(sp["dx"]) * 0.75
        inset = gap_pt * k / 2  # the box stays off the frame line itself
        left, row = label_rows(lines, (frame.x0 + inset, frame.x1 - inset), gap_pt * k)[index]
        fs = note.get_fontsize()
        _, first = offset_pt(sp, fs, inward_reach_pt(note.axes, sp["tick"]))
        pitch = max(b.height for b in boxes) / k + 2 * PAD_EM * fs + ROW_GAP_PT
        note.xyann = ((left + pad - lines[index][0]) / k, first - row * pitch)
        refresh_backing(note)
        place(renderer)

    for i, note in enumerate(notes):
        note.update_positions = partial(settle, i, note.update_positions)
        note.set_in_layout(False)  # as on the canvas: a label never makes the plot smaller
