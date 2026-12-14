"""Where a page panel stands, for reading order (the auto labels (a), (b), ...).

A panel is PINNED when it carries a ``page_rect`` and otherwise stands in its grid cell. Labels run
top to bottom, then left to right, by the panel's plot area: a pinned panel's own rectangle, a cell
panel's cell less the room its tick numbers and axis titles need. The inset is the one
``frontend/src/lib/pageFreePlace.ts`` uses, so a panel pinned where its cell put it sorts exactly
where it did before it was pinned, and the window numbers panels as the export does.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from quantized.calc.figure_page import PagePanel

__all__ = ["cell_rect", "reading_order"]

# Left, top, width, height shares of a cell that the plot area takes (pageFreePlace.ts INSET).
_INSET = (0.14, 0.06, 0.82, 0.74)


def cell_rect(p: PagePanel, rows: int, cols: int) -> tuple[float, float, float, float]:
    """The plot area of ``p``'s grid cell (every cell its span covers), as page fractions."""
    cw = p.col_span / cols
    ch = p.row_span / rows
    return (
        p.col / cols + cw * _INSET[0],
        p.row / rows + ch * _INSET[1],
        cw * _INSET[2],
        ch * _INSET[3],
    )


def reading_order(panels: Sequence[PagePanel], rows: int, cols: int) -> list[PagePanel]:
    """``panels`` top to bottom, left to right by plot area, the larger first on a tie."""

    def key(p: PagePanel) -> tuple[float, float, float]:
        x, y, w, h = p.page_rect if p.page_rect is not None else cell_rect(p, rows, cols)
        return (y, x, -w * h)

    return sorted(panels, key=key)
