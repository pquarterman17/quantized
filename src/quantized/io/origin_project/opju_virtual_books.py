"""A virtual matrix as a matrix book (ledger F-677 to F-681).

A virtual matrix has no cells of its own: it is a RANGE of a worksheet (``opju_data_ranges``,
reached by ``opju_vm_links``). This module cuts that range out of the already-decoded sheet and
gives it the shape every matrix import has (``opj_matrix.build_matrix_book``), so the map view
opens it, and says where it came from in ``metadata["origin_virtual_matrix"]``.

* **Z** is the cell block ``rows r1..r2`` x ``columns c1..c2``; text and missing cells are NaN.
* **X and Y** each name a range of the same size as one side of Z: a data column (values down
  the rows), a data row (values across the columns) or a label row (a negative row number: the
  columns' Long Name, Units or Comments). The axis X names runs along the matrix' columns, the
  axis Y names along its rows, so a Z whose X is a column range is stored transposed.
* **A label row** is read only when the stub names its source (``Long Name``, ``Comments``,
  ``Units``; the English or Chinese UI form): its number depends on how many label rows the sheet
  shows (``-4`` is the Long Name of a four-row header, ``-5`` of a five-row one), so the number
  alone says nothing. An unnamed or user-parameter source gives no axis values (the 1-based cell
  index), never a refusal.
* **Values** that are all numbers and strictly rise or fall are the axis; any other labels leave
  the cell index. Uneven spacing and descending order are kept as they stand.

A range that does not fit its Z, a sheet whose columns are not all lettered, or an axis that
repeats stays unopened. Pure library: parsed columns in, DataStructs out.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.io.origin_project.opju_data_ranges import DataRange
from quantized.io.origin_project.opju_vm_links import SheetRef, VmRef
from quantized.io.origin_project.windows import BookMeta, ColumnMeta

__all__ = ["LABEL_SOURCES", "build_virtual_book", "column_letter"]

_LETTERS = re.compile(r"[A-Z]{1,3}")
# the stub's label-source string -> the ColumnMeta field it names
LABEL_SOURCES = {
    "Long Name": "long_name",
    "长名称": "long_name",
    "Units": "unit",
    "单位": "unit",
    "Comments": "comment",
    "注释": "comment",
}
_END = -1  # an end of -1 after a non-negative start is "to the last" (row -1 is a label row)


def column_letter(i: int) -> str:
    """Origin's lettering of a 0-based column index: A..Z, AA..AZ, BA.."""
    s = ""
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        s = chr(65 + r) + s
    return s


def _numbers(vals: Sequence[Any]) -> NDArray[np.float64] | None:
    """The values as strictly monotonic finite numbers, or ``None``."""
    try:
        a = np.asarray([float(str(v)) if isinstance(v, str) else float(v) for v in vals])
    except (ValueError, TypeError):
        return None
    if a.size == 0 or not np.all(np.isfinite(a)):
        return None
    d = np.diff(a)
    return a if a.size == 1 or bool(np.all(d > 0) or np.all(d < 0)) else None


class _Sheet:
    """The decoded cells of one sheet, by column letter."""

    def __init__(
        self,
        numeric: Mapping[str, NDArray[np.float64]],
        text: Mapping[str, Sequence[str]],
        meta: BookMeta | None,
    ) -> None:
        self.numeric, self.text = numeric, text
        self.meta = meta.columns if meta is not None else {}
        held = [*numeric, *text]
        self.ok = bool(held) and all(_LETTERS.fullmatch(c) for c in held)
        self.nrows = max(
            [len(v) for v in numeric.values()] + [len(v) for v in text.values()] or [0]
        )
        idx = [self._index(c) for c in held]
        self.ncols = max(idx, default=-1) + 1

    @staticmethod
    def _index(letter: str) -> int:
        n = 0
        for ch in letter:
            n = n * 26 + ord(ch) - 64
        return n - 1

    def column(self, c: int, r1: int, r2: int) -> list[Any]:
        """Rows ``r1..r2`` of column ``c``: floats (NaN when missing), or the text cells."""
        letter = column_letter(c)
        if letter in self.numeric:
            a = self.numeric[letter]
            return [float(a[r]) if r < len(a) else float("nan") for r in range(r1, r2 + 1)]
        if letter in self.text:
            t = self.text[letter]
            return [t[r] if r < len(t) else "" for r in range(r1, r2 + 1)]
        return [float("nan")] * (r2 - r1 + 1)

    def label(self, c: int, field: str) -> str:
        meta: ColumnMeta | None = self.meta.get(column_letter(c))
        return str(getattr(meta, field, "") or "").strip() if meta is not None else ""


def _norm(g: DataRange, sheet: _Sheet) -> DataRange:
    r2 = sheet.nrows - 1 if g.r2 == _END and g.r1 >= 0 else g.r2
    c2 = sheet.ncols - 1 if g.c2 == _END and g.c1 >= 0 else g.c2
    return DataRange(g.name, g.r1, g.c1, r2, c2)


def _role(
    g: DataRange | None, z: DataRange, sheet: _Sheet, text: str | None
) -> tuple[str, NDArray[np.float64] | None, str] | None:
    """``(side, values, source)`` of an X / Y role, or ``None`` when its range does not fit Z.
    ``side`` is ``cols`` (one value per Z column), ``rows`` or ``none`` (cell index)."""
    if g is None:
        return "none", None, "index"
    g = _norm(g, sheet)
    if g.r1 == g.r2 < 0 and (g.c1, g.c2) == (z.c1, z.c2):
        field = LABEL_SOURCES.get(text or "")
        if field is None:
            return "cols", None, "label row, source not named: index"
        vals = [sheet.label(c, field) for c in range(z.c1, z.c2 + 1)]
        return "cols", _numbers(vals), "label row: " + field
    if g.r1 == g.r2 >= 0 and (g.c1, g.c2) == (z.c1, z.c2):
        vals = [sheet.column(c, g.r1, g.r1)[0] for c in range(z.c1, z.c2 + 1)]
        return "cols", _numbers(vals), "data row"
    if g.c1 == g.c2 >= 0 and (g.r1, g.r2) == (z.r1, z.r2) and g.r1 >= 0:
        return "rows", _numbers(sheet.column(g.c1, g.r1, g.r2)), "data column"
    return None


def build_virtual_book(
    ref: VmRef,
    sheet_ref: SheetRef,
    numeric: Mapping[str, NDArray[np.float64]],
    text: Mapping[str, Sequence[str]],
    meta: BookMeta | None,
    inventory: list[dict[str, object]],
) -> DataStruct | None:
    """The matrix book of one virtual matrix, or ``None`` (module docstring)."""
    rec = ref.record
    sheet = _Sheet(numeric, text, meta)
    if rec is None or not sheet.ok or not sheet.nrows:
        return None
    by = {g.name: g for g in rec.ranges}
    if "Z" not in by or set(by) - {"X", "Y", "Z", "S"}:
        return None
    z = _norm(by["Z"], sheet)
    if min(z.r1, z.c1) < 0 or z.r2 < z.r1 or z.c2 < z.c1 or z.r2 >= sheet.nrows:
        return None
    texts = ref.texts
    x = _role(by.get("X"), z, sheet, texts[0] if len(texts) > 0 else None)
    y = _role(by.get("Y"), z, sheet, texts[1] if len(texts) > 1 else None)
    if x is None or y is None:
        return None
    cells = np.asarray(
        [
            [v if isinstance(v, float) else float("nan") for v in sheet.column(c, z.r1, z.r2)]
            for c in range(z.c1, z.c2 + 1)
        ],
        dtype=float,
    ).T  # sheet orientation: rows x columns
    nrows, ncols = cells.shape
    sides = (x[0], y[0])
    if sides in (("cols", "cols"), ("rows", "rows")):
        return None
    transposed = x[0] == "rows" or y[0] == "cols" or sides == ("none", "none")
    if transposed:
        cells = cells.T
    ny, nx = cells.shape
    ax = x[1] if x[1] is not None else np.arange(1, nx + 1, dtype=float)
    ay = y[1] if y[1] is not None else np.arange(1, ny + 1, dtype=float)
    if len(ax) != nx or len(ay) != ny:
        return None
    known = x[1] is not None and y[1] is not None
    name = ref.name
    values = np.column_stack([np.tile(ax, ny), np.repeat(ay, nx), cells.reshape(-1)])
    metadata: dict[str, Any] = {
        "source_format": "origin_opju",
        "origin_book": name,
        "origin_book_long": name,
        "origin_books": inventory,
        "x_column_name": "X",
        "is2D": True,
        "map_shape": [ny, nx],
        "axis1_name": "Y",
        "axis2_name": "X",
        "default_value_channels": [2],
        "default_trace": "Scatter",
        "origin_matrix": {
            "sheet": name,
            "rows": ny,
            "cols": nx,
            "x_range": [float(ax[0]), float(ax[-1])],
            "y_range": [float(ay[0]), float(ay[-1])],
            "coordinates_recovered": known,
        },
        "origin_virtual_matrix": {
            "note": "a virtual matrix: a range of a worksheet, derived on import",
            "source_book": sheet_ref.key,
            "z_range": [z.r1, z.c1, z.r2, z.c2],
            "x_source": x[2],
            "y_source": y[2],
            "transposed": transposed,
            "cells": [nrows, ncols],
        },
    }
    return DataStruct.create(
        np.asarray(values[:, 0], dtype=float),
        values,
        labels=["X", "Y", "Z"],
        units=["", "", ""],
        metadata=metadata,
    )
