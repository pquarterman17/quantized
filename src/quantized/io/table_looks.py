"""Cell looks (fill, font colour, bold, italic, alignment) in an Excel export.

The frontend (``worksheetLooksWire.ts``) sends the sheet's looks the way the worksheet stores
them, in EXPORTED coordinates and with the colours already resolved to ``#rrggbb`` (the palette
lives in ``lib/cellLooks.ts`` and nowhere else): whole-column looks, whole-row looks and single-
cell looks. The writer resolves them like the grid does, field by field: the cell's own look,
else its row's, else its column's (``tests/fixtures/cell_looks_wire.json`` pins both sides). A
column look is ONE record on the wire however many rows the column has. Only ``.xlsx`` carries
looks: CSV, TSV and PDF have no place for them, and the default export (a sheet without looks)
is byte-identical to before.

Pure ``io`` layer; ``openpyxl`` is imported by the caller (``table_export.format_xlsx``).
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

__all__ = ["ExportLook", "ExportLooks", "apply_looks", "ink_for", "resolve_look"]

_HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
_ALIGNS = ("left", "center", "right")


@dataclass(frozen=True)
class ExportLook:
    """One look; an absent field is not set (Excel's default or the lower layer shows)."""

    fill: str | None = None
    color: str | None = None
    bold: bool = False
    italic: bool = False
    align: str | None = None

    def over(self, lower: ExportLook | None) -> ExportLook:
        """This look drawn over ``lower``, field by field."""
        if lower is None:
            return self
        return ExportLook(
            self.fill or lower.fill,
            self.color or lower.color,
            self.bold or lower.bold,
            self.italic or lower.italic,
            self.align or lower.align,
        )

    def check(self) -> None:
        for name in ("fill", "color"):
            v = getattr(self, name)
            if v is not None and not _HEX.match(v):
                raise ValueError(f"a cell look's {name} must be #rrggbb, got {v!r}")
        if self.align is not None and self.align not in _ALIGNS:
            raise ValueError(
                f"a cell look's alignment must be one of {_ALIGNS}, got {self.align!r}"
            )


@dataclass(frozen=True)
class ExportLooks:
    """Looks of one sheet in 0-based exported DATA row and column numbers."""

    cols: Mapping[int, ExportLook] = field(default_factory=dict)
    rows: Mapping[int, ExportLook] = field(default_factory=dict)
    cells: Mapping[tuple[int, int], ExportLook] = field(default_factory=dict)

    def __bool__(self) -> bool:
        return bool(self.cols or self.rows or self.cells)

    def check(self, n_rows: int, n_cols: int) -> None:
        for look in (*self.cols.values(), *self.rows.values(), *self.cells.values()):
            look.check()
        if any(not 0 <= c < n_cols for c in self.cols) or any(
            (not 0 <= c < n_cols) for _, c in self.cells
        ):
            raise ValueError("a cell look points at a column outside the table")
        if any(not 0 <= r < n_rows for r in self.rows) or any(
            (not 0 <= r < n_rows) for r, _ in self.cells
        ):
            raise ValueError("a cell look points at a row outside the table")


def ink_for(fill: str) -> str:
    """Readable ink on ``fill``: dark on a light fill, light on a dark one (WCAG relative luminance,
    split at 0.4; the same rule as ``inkFor`` in ``lib/cellLooks.ts``)."""
    chans = []
    for i in (1, 3, 5):
        c = int(fill[i : i + 2], 16) / 255
        chans.append(c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4)
    luminance = 0.2126 * chans[0] + 0.7152 * chans[1] + 0.0722 * chans[2]
    return "#111111" if luminance > 0.4 else "#ffffff"


def resolve_look(looks: ExportLooks, row: int, col: int) -> ExportLook | None:
    """The look of data cell (``row``, ``col``): own fields, else row's, else column's."""
    out = looks.cols.get(col)
    for layer in (looks.rows.get(row), looks.cells.get((row, col))):
        if layer is not None:
            out = layer.over(out)
    return out


def apply_looks(
    ws: Any, looks: ExportLooks, first_row: int, n_rows: int, n_cols: int, openpyxl_styles: Any
) -> None:
    """Style ``ws`` (data from sheet row ``first_row``, 1-based); cells outside every look stay."""
    styles = openpyxl_styles
    cache: dict[ExportLook, tuple[Any, Any, Any]] = {}

    def style(look: ExportLook) -> tuple[Any, Any, Any]:
        got = cache.get(look)
        if got is None:
            fill = (
                styles.PatternFill("solid", start_color=look.fill[1:], end_color=look.fill[1:])
                if look.fill
                else None
            )
            ink = look.color or (ink_for(look.fill) if look.fill else None)
            font = styles.Font(
                name="Calibri",
                size=11,
                bold=look.bold,
                italic=look.italic,
                color=ink[1:] if ink else None,
            )
            align = styles.Alignment(horizontal=look.align) if look.align else None
            got = cache[look] = (fill, font, align)
        return got

    touched: set[tuple[int, int]] = {(r, c) for c in looks.cols for r in range(n_rows)}
    touched |= {(r, c) for r in looks.rows for c in range(n_cols)}
    touched |= set(looks.cells)
    for r, c in touched:
        look = resolve_look(looks, r, c)
        if look is None:
            continue
        fill, font, align = style(look)
        cell = ws.cell(row=first_row + r, column=c + 1)
        if fill is not None:
            cell.fill = fill
        cell.font = font
        if align is not None:
            cell.alignment = align
