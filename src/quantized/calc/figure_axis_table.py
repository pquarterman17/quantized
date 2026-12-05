"""The group table under a category axis (plan item 53, S57), export side.

The stage posts the rows as strings (``axis_style.table``; ``lib/axisTable.ts`` builds them once, so
the screen and the figure print the same numbers); this draws them as text rows under the tick
labels, one column under each box, with the row names to the left of the axes. Which columns fit
is ONE rule with the canvas, :func:`table_step`, pinned by ``tests/fixtures/wire/axis_table.json``.
The rows sit in points below the axes (below the tick labels and any second tier, measured from
the figure's own renderer); the x title is pushed down by the table's height, so nothing overlaps.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import matplotlib as mpl
from matplotlib.transforms import ScaledTranslation, blended_transform_factory

from quantized.calc.figure_label_step import hinted_label, label_hint

__all__ = ["draw_axis_table", "set_x_title", "table_hint", "table_step"]

CHAR_EM = 0.6  # one character's width, in em, of the tick font (the canvas's 6 px at 10 px)
LINE_EM = 1.25  # a row's height, in em
GAP_PT = 3.0  # between the labels above and the first row


def table_step(widest_chars: int, char_w: float, pitch: float) -> int:
    """Every ``step``-th column is drawn when the widest cell plus one character of air is wider
    than a slot. Twin of ``lib/axisTable.tableStep``."""
    if not pitch > 0:
        return 1
    return max(1, math.ceil((widest_chars + 1) * char_w / pitch - 1e-9))


def table_hint(step: int) -> str | None:
    """The x title's note on a table that shows fewer columns than there are groups."""
    return f"table: 1 in {step} groups" if step > 1 else None


def draw_axis_table(
    ax: Any,
    ticks: Sequence[float],
    table: dict[str, Any],
    outer: Any | None = None,
) -> str | None:
    """Draw ``table`` (``{"rows": [{"label", "cells"}]}``, one cell per tick) under ``ax``'s tick
    labels and make room for it: the x title (on ``outer`` of a two-tier axis, else ``ax``) is
    pushed down by the table's height. Returns the title's note when columns were left out."""
    rows = table["rows"]
    if not rows or not ticks:
        return None
    fig = ax.figure
    size = (
        float(mpl.rcParams["xtick.labelsize"])
        if not isinstance(mpl.rcParams["xtick.labelsize"], str)
        else 10.0
    )
    fig.canvas.draw()  # the labels' real extents, to start the rows below them
    renderer = fig._get_renderer()
    shown = [*ax.get_xticklabels(), *(outer.get_xticklabels(minor=True) if outer else [])]
    labels = [t for t in shown if t.get_text()]
    low = min((t.get_window_extent(renderer).y0 for t in labels), default=ax.bbox.y0)
    scale = 72.0 / float(fig.dpi)
    depth = max(0.0, (ax.bbox.y0 - low) * scale) + GAP_PT
    # tight_layout shrinks the axes a little after this: count the columns for 85 % of the width
    pitch = 0.85 * float(ax.get_window_extent(renderer).width) * scale / max(1, len(ticks))
    widest = max(len(str(c)) for r in rows for c in r["cells"])
    step = table_step(widest, CHAR_EM * size, pitch)
    line = size * LINE_EM
    where = blended_transform_factory(ax.transData, ax.transAxes)
    names = blended_transform_factory(ax.transAxes, ax.transAxes)
    drops = [
        ScaledTranslation(0, -(depth + (k + 0.5) * line) / 72.0, fig.dpi_scale_trans)
        for k in range(len(rows))
    ]
    first_left = ax.bbox.x0
    for row, drop in zip(rows, drops, strict=True):
        for i, (tick, cell) in enumerate(zip(ticks, row["cells"], strict=False)):
            if i % step == 0:
                t = ax.text(
                    tick,
                    0,
                    str(cell),
                    transform=where + drop,
                    ha="center",
                    va="center",
                    fontsize=size,
                    clip_on=False,
                    gid="axis-table-cell",
                )
                if i == 0:  # the first column's widest cell may reach left of the axes
                    first_left = min(first_left, t.get_window_extent(renderer).x0)
    gap = (ax.bbox.x0 - first_left) * scale + 4.0  # the names stand clear of it
    for row, drop in zip(rows, drops, strict=True):
        ax.text(
            0,
            0,
            str(row["label"]),
            transform=names + drop + ScaledTranslation(-gap / 72.0, 0, fig.dpi_scale_trans),
            ha="right",
            va="center",
            fontsize=size,
            color="0.35",
            clip_on=False,
            gid="axis-table-name",
        )
    height = len(rows) * line + GAP_PT
    target = outer if outer is not None else ax
    target.xaxis.labelpad = float(target.xaxis.labelpad) + height
    return table_hint(step)


def set_x_title(ax: Any, outer: Any | None, x_label: str, table: dict[str, Any] | None) -> None:
    """Set the x title of a categorical figure: ``x_label`` with the thinned-labels note
    (``figure_label_step``) and, when the group ``table`` leaves columns out, its note; the table
    itself is drawn first so the title clears it. On ``outer`` (the second tier's axis) if any."""
    target = outer if outer is not None else ax
    slot_ticks = getattr(ax, "_qz_slot_ticks", None)
    note = draw_axis_table(ax, slot_ticks or list(ax.get_xticks()), table, outer) if table else None
    if x_label or label_hint(ax) or note:
        text = hinted_label(ax, x_label)
        target.set_xlabel(f"{text} \u00b7 {note}" if note and text else note or text)
