"""A table's box sized from its text in the FINAL layout (pure layer: matplotlib only).

``figure_table_fit`` sizes a table's box in axes fractions while the figure is drawn; the layout
(``tight_layout``, the legend fit) then changes the axes' size, and fractions of a smaller axes
are a smaller box around the same text: the cells clip it. :func:`refit_table` runs after the
layout and sizes the box from its text again, so every cell holds its whole text.

The text never clips. It keeps its size while the box fits the axes; else it shrinks to the
floor (:data:`~quantized.calc.figure_table_fit.MIN_PT`), and below it (to :data:`HARD_MIN_PT`)
only when the table is larger than the axes even then. A table that cannot fit at
:data:`HARD_MIN_PT` keeps that size and may reach over the axes' edge: legible and overlapping,
never cut. A ``spot`` (the least-covered place inside the axes) is searched when asked for.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from quantized.calc.figure_table_fit import MIN_PT, fit_columns, need_inches
from quantized.calc.figure_table_place import inside_spot

__all__ = ["HARD_MIN_PT", "refit_table"]

HARD_MIN_PT = 3.0


def _axes_inches(host: Any) -> tuple[float, float]:
    box = host.get_window_extent(host.figure.canvas.get_renderer())
    dpi = float(host.figure.dpi)
    return box.width / dpi, box.height / dpi


def refit_table(
    host: Any, table: Any, cells: Sequence[Sequence[str]], header: bool, size: float,
    *, floor: float = MIN_PT, spot: bool = False, grow_only: bool = False,
) -> float:
    """Resize ``table`` (box and text) so its text fits its cells in the current layout; returns the
    text size. The box keeps its left and top edge and moves back inside the axes when growing took
    it over an edge; with ``spot`` it goes to the least-covered place instead. ``grow_only`` never
    makes the box smaller than it was."""
    ax_w, ax_h = _axes_inches(host)
    if ax_w <= 0 or ax_h <= 0:
        return size
    use = size
    while True:
        w_in, h_in = need_inches(host, cells, use, header)
        w, h = w_in / ax_w, h_in / ax_h
        fits = w <= 1.0 and h <= 1.0
        if fits or use - 0.5 < (HARD_MIN_PT if use <= floor else floor):
            break
        use -= 0.5
    left, bottom, cur_w, cur_h = (float(v) for v in table._bbox)
    if grow_only:
        w, h = max(w, cur_w), max(h, cur_h)
    if spot and w <= 1.0 and h <= 1.0:
        shown = table.get_visible()
        table.set_visible(False)  # the table is not an obstacle to itself (figure_note_hits)
        try:
            left, bottom, cost = inside_spot(host, (w, h), (left, bottom))
            table._qz_on_data = cost != (0, 0)
        finally:
            table.set_visible(shown)
    left = max(min(left, 1.0 - w), 0.0)
    bottom = max(min(bottom, 1.0 - h), 0.0)
    table._bbox = [left, bottom, w, h]
    table.set_fontsize(use)
    fit_columns(host, table, cells, use, header)
    table.set_clip_on(False)
    table.set_clip_path(None)
    return use
