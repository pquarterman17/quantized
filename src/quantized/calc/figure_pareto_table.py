"""The Pareto table's header row: the category names, each shown whole.

The table puts one column under every bar, so a name has the bar's slot to itself. A name wider
than that overlapped its neighbours (and was cut to an ellipsis on the canvas,
``Stage/statParetoTable.ts``, its twin). The header is fitted by the shared category-label rule
(:func:`fit_category_labels`, pinned by ``tests/fixtures/wire/stat_label_fit.json``): upright when
every name fits, else broken at its word breaks (at most three lines), else the same at a smaller
size, else turned (45 degrees, or 90 when the slot is too narrow for that). No name is dropped:
every column keeps its own. The header row grows to the lines or depth it needs and the table's
other rows keep their height.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

from quantized.calc.figure_label_fit import fit_category_labels, wrap_to_width

__all__ = ["TABLE_FONT_PT", "TableHeader", "plan_table_header"]

TABLE_FONT_PT = 8.0
#: Share of a slot a name may fill (the cells are open, so neighbours' text would touch at 100 %).
SLOT_SHARE = 0.94
_LINE_EM = 1.25


@dataclass(frozen=True)
class TableHeader:
    """How the header row is set: its texts (``\\n`` between wrapped lines), the share of the table
    font, the rotation, and the row's height in rows of the table (1.0 = one plain row)."""

    texts: list[str]
    scale: float
    rotation: int
    rows: float


def plan_table_header(
    names: Sequence[str], measure_at_table_font: Callable[[str], float], pitch: float,
) -> TableHeader:
    """The header of a table whose columns are ``pitch`` wide (points); ``measure_at_table_font`` is
    the width, in points, of a text at :data:`TABLE_FONT_PT`."""
    slot = pitch * SLOT_SHARE
    line = TABLE_FONT_PT * _LINE_EM
    rotation, wrap, scale = fit_category_labels(names, 0, False, measure_at_table_font, slot, line)
    if rotation:
        widest = max((measure_at_table_font(s) for s in names), default=0.0)
        theta = math.radians(rotation)
        depth = widest * math.sin(theta) + line * math.cos(theta)
        return TableHeader(list(names), 1.0, rotation, max(1.0, depth / line * 1.1))
    if not wrap:
        return TableHeader(list(names), 1.0, 0, 1.0)
    lines = [wrap_to_width(s, measure_at_table_font, slot / scale) or [s] for s in names]
    rows = float(max(len(ln) for ln in lines)) * scale
    return TableHeader(["\n".join(ln) for ln in lines], scale, 0, rows)
