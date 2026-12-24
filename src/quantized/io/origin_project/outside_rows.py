"""Cells outside a column's displayed rows ("Set as Begin / End") become masked cells.

Origin keeps such a cell's value and hides it: the worksheet greys it, ``col[i]`` reads missing,
``total`` / ``mean`` / ``count``, a column formula and a plot's Y leave it out, and the value is
back as soon as the range is reset (Origin 2026b COM, ledger F-1532). quantized has the same state
per cell: the cell is NaN and its number waits in the private sidecar ``CELL_MASK_KEY``
(``row_sidecars``, frontend ``lib/cellMask.ts``), so no consumer needs to know about it, and the
user can unmask it. Both readers call :func:`split_rows` on what a column stores and
:func:`with_outside_rows` on the book built from it.

* An X column is the exception: Origin's plot draws every point at its stored X whatever the X
  column's range is (same evidence), so every column designated X keeps its numbers, the first
  one of the sheet and the later ones of an X Y X Y sheet alike.
* A text or complex cell has no mask in quantized; it is left blank and counted as a loss.
* A run of zeros up to the END of the allocated rows is unfilled storage, not values (an integer
  or float32 column has no blank; a column written by a script is zero-filled).

Which rows are displayed is the window record's say in both containers (``opju_window_rows``,
``opj_window_rows``), never decided here.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import replace

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct
from quantized.row_sidecars import CELL_MASK_KEY

__all__ = ["split_rows", "with_outside_rows"]

_Floats = NDArray[np.float64]


def split_rows(
    stored: _Floats, first: int, end: int, *, no_blank: bool = False
) -> tuple[_Floats, _Floats | None]:
    """``(shown, outside)`` of a column's stored cells (every allocated row, blank = NaN) whose
    displayed rows are ``[first, end)``.

    ``shown`` holds NaN at every row outside and is long enough for the last value outside;
    ``outside`` has the same length and holds only those values, or is None when there are none.
    ``no_blank``: the storage type has no blank cell, so zeros alone above ``first`` say nothing.
    """
    end = min(end, len(stored))
    first = min(first, end)
    head, tail = stored[:first], stored[end:]
    if no_blank and not np.any(head):
        head = np.full(first, np.nan)
    nonzero = np.flatnonzero(tail != 0)  # NaN counts: zeros below a blank are cells, not padding
    tail = tail[: nonzero[-1] + 1] if nonzero.size else tail[:0]
    filled = np.flatnonzero(np.isfinite(tail))
    tail = tail[: filled[-1] + 1] if filled.size else tail[:0]
    if not tail.size and not np.isfinite(head).any():
        if end == len(stored) and not first:
            return stored, None
        shown = stored[:end].copy()
        shown[:first] = np.nan
        return shown, None
    shown = stored[: end + len(tail)].copy()
    outside = np.full(len(shown), np.nan)
    outside[:first], outside[end:] = head, tail
    shown[:first] = shown[end:] = np.nan
    return shown, outside


def with_outside_rows(
    ds: DataStruct, outside: Sequence[tuple[str, _Floats]] | None
) -> DataStruct:
    """``ds`` with the values its columns (by short name) hold outside their displayed rows:
    masked cells of the value channels, the plain numbers of every X column."""
    if not outside:
        return ds
    shorts = [str(c) for c in ds.metadata.get("origin_column_names") or []]
    x = ds.metadata.get("x_column_name") or None
    roles = ds.metadata.get("column_designations") or {}
    time, values = ds.time, ds.values
    side: dict[str, list[float | str]] = {}
    for col, cells in outside:
        n = min(len(cells), len(time))
        if col == x:
            time = np.array(time, dtype=float)
            time[:n] = np.where(np.isfinite(cells[:n]), cells[:n], time[:n])
        elif shorts.count(col) != 1:
            continue
        elif roles.get(col) == "X":
            ch = shorts.index(col)
            values = np.array(values, dtype=float)
            values[:n, ch] = np.where(np.isfinite(cells[:n]), cells[:n], values[:n, ch])
        else:
            side[str(shorts.index(col))] = [
                float(v) if np.isfinite(v) else "" for v in cells[:n]
            ]
    meta = {**ds.metadata, CELL_MASK_KEY: side} if side else ds.metadata
    return replace(ds, time=time, values=values, metadata=meta)
