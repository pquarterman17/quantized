"""A worksheet's cells as a bounded grid (``io/excel.py``, ``io/excel_xls.py``).

The import pads every row out to the widest one, so one far-off cell costs a
whole grid of blanks. A sheet is bounded by its cell count; the sheets of one
file also share a budget of blank padding cells (:func:`padding_budget`).
Ordinary sheets pad little, so they do not use it up.

Pure layer.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

__all__ = ["SheetTooLarge", "charge_padding", "padding_budget", "read_grid"]


class SheetTooLarge(ValueError):
    """A sheet over a size limit (not a sheet without data)."""


# blank cells the current file may still pad; None outside a many-sheet import
_BLANKS: ContextVar[list[int] | None] = ContextVar("excel_blank_cells", default=None)


@contextmanager
def padding_budget(cells: int) -> Iterator[None]:
    """Every grid read inside shares ``cells`` blank padding cells."""
    token = _BLANKS.set([cells])
    try:
        yield
    finally:
        _BLANKS.reset(token)


def _too_large(name: str, what: str) -> SheetTooLarge:
    return SheetTooLarge(
        f"{name}: {what}; a far-off cell is the usual cause, so delete the stray "
        "cells or split the workbook"
    )


def charge_padding(name: str, blanks: int, *, take: bool = True) -> None:
    """Refuse ``blanks`` padding cells over what the file has left, and (``take``) use them."""
    left = _BLANKS.get()
    if left is None:
        return
    if blanks > left[0]:
        raise _too_large(name, "the sheets together pad too many blank cells")
    if take:
        left[0] -= blanks


def read_grid(
    worksheet: Any, name: str, max_rows: int | None, max_cells: int
) -> list[list[Any]]:
    """The sheet's cells as rows with trailing blanks trimmed (the first
    ``max_rows`` only, when given).

    The ``<dimension>`` tag is ignored: openpyxl pads every row to its width,
    and a wrong ``A1:XFD...`` tag would refuse a 2-column sheet past ~2,048
    rows. Two counts stay under ``max_cells``: the cells read (each row at
    least one, so a run of missing rows counts), and rows x widest trimmed
    row, the grid the import pads them to."""
    worksheet.reset_dimensions()
    grid: list[list[Any]] = []
    scanned = filled = 0
    width = 1
    for row in worksheet.iter_rows(values_only=True):
        if max_rows is not None and len(grid) >= max_rows:
            break
        scanned += max(1, len(row))
        end = len(row)
        while end and row[end - 1] is None:
            end -= 1
        width = max(width, end)
        cells = (len(grid) + 1) * width
        if scanned > max_cells or cells > max_cells:
            raise _too_large(name, f"sheet spans more than {max_cells} cells")
        trimmed = list(row[:end])
        filled += end - trimmed.count(None)
        charge_padding(name, cells - filled, take=False)  # stop before building more
        grid.append(trimmed)
    charge_padding(name, len(grid) * width - filled)
    return grid
