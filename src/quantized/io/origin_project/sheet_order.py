"""Where Origin puts each of a worksheet's columns (F-570).

The importer used to keep a book's columns in two groups, numeric channels (``.values``) and text
columns (``metadata["origin_text_columns"]``), each in the order the dataset records stand in the
file, which is not the sheet's. This module says the SHEET's order: every held column's short
name, in Origin's left-to-right order. ``metadata["origin_column_order"]`` records it for a sheet
with text columns (F-570), and the numeric channels themselves are put in it (F-590,
:func:`in_sheet_order`). A channel's NUMBER is therefore a function of the reader's version: a
saved workspace holds channel numbers (``yKeys``, fit records, formulas), and a book still waiting
to be loaded is read again from the file by the current reader, so that re-read asks for the old
file-record order (``file_order``, ``routes/books.py``) when the saved stub was made before.

Where the order is proven:

* ``.opj``: the window section lists a sheet's columns in sheet order and ``windows`` keeps that
  order in ``col_meta``. COM list of every corpus project (``column_oracle``): 471 of 471 first
  sheets complete in the record are equal, and the 3 sheets of ``Moke.opj`` whose author moved a
  column (A B E H C D ..) are equal too, which a lettering rule could not give.
* ``.opju``: the marker run is read by position and mapped through Origin's lettering (A .. Z,
  AA ..), so for a sheet whose columns are all lettered the order is the lettering: COM, 3,301 of
  3,301 sheets equal (an ``.opju`` sheet whose author moved a column is not in the corpus; it
  would be ordered by letter). A sheet with any other column name (a name the author typed) is
  not ordered: the importer's own grouping stays for it, as before.

Pure library: names in, names out.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import TypeVar

__all__ = ["in_sheet_order", "sheet_column_order"]

_LETTERS = re.compile(r"[A-Z]{1,3}")
_T = TypeVar("_T")


def sheet_column_order(
    source_format: str,
    numeric: Sequence[str],
    text: Sequence[str],
    col_meta: Mapping[str, object],
) -> list[str] | None:
    """The held columns' short names in Origin's sheet order, or ``None`` (no proven order)."""
    held = [*numeric, *text]
    if len(set(held)) != len(held) or len(held) < 2:
        return None
    if source_format == "origin_opj":
        order = [c for c in col_meta if c in set(held)]
        return order if len(order) == len(held) else None
    if source_format == "origin_opju" and all(_LETTERS.fullmatch(c) for c in held):
        return sorted(held, key=lambda c: (len(c), c))
    return None


def in_sheet_order(
    cols: Sequence[tuple[str, _T]], order: Sequence[str] | None
) -> list[tuple[str, _T]]:
    """``cols`` (``(short name, values)`` pairs) in ``order`` (stable; a name the order does not
    list goes last). The importer's channel order for a sheet whose order is proven (F-590): the
    channels stand where the author put them, and a worksheet, a picker and a figure's column keys
    all count the same columns. ``order`` ``None`` keeps ``cols`` as they are."""
    if not order:
        return list(cols)
    at = {c: i for i, c in enumerate(order)}
    return sorted(cols, key=lambda cv: at.get(cv[0], len(at)))
