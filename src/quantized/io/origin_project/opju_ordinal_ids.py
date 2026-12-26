"""A column id with no record, read as its dataset's place in the file (F-911).

``opju_figure_curves.column_id_table`` resolves an id through the column RECORDS of the
workbook windows. Some columns have none: the columns of an analysis result sheet (a Pareto
bin table) and the datasets no window owns (a deleted book's leftovers, F-037). A plot of one
carries an id the table does not hold (F-910 names the layer, it cannot bind it).

The dataset headers are written in id order: the id of a column is its 1-based place among ALL
the file's dataset headers (``opju_blocks.find_headers``): matrices, loose datasets and function
plots (``F1``) take a place too (F-1668: counting the columns only refused 9 projects, SOP_meas
with its 2,423 recorded ids among them). The records the table does hold prove it per file: 559
of the 590 corpus ``.opju`` have EVERY recorded id equal to its header's place, and the others
are left out (a header of another name, or no record to compare). So the reading is used only
for a file whose table passes all of:

* at least two recorded ids, every one of them at the place its own ``(book, column)`` names
  (the book compared case-insensitively, as Origin does);
* no recorded id past the last header (a deleted dataset would shift every later place).

An id with no record then names the header at its place, unless it is an id some record
claimed and the table dropped (a poisoned or Z id). Origin read-back of every plot of the
layers it changes (``docs/origin_re/ordinal_ids_2026-12.md``): the dataset and the plotted
values equal the header's. An id past the last header stays unresolved (the 35850 to 37385 of a
fit page were compressed bytes read as ids, not columns: ``opju_packed_layer``, F-916).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import NamedTuple

from quantized.io.origin_project.opju_blocks import find_headers
from quantized.io.origin_project.opju_column_records import parse_column_record
from quantized.io.origin_project.opju_curve_token import column_id_records
from quantized.io.origin_project.opju_figure_curves import ColumnIdTable, opju_pages
from quantized.io.origin_project.opju_function_plots import FunctionPlot, function_plots
from quantized.io.origin_project.opju_loose_books import loose_books
from quantized.io.origin_project.opju_memo import last_call
from quantized.io.origin_project.tree_opju import iter_opju_windows

__all__ = [
    "MIN_ANCHORS",
    "OrdinalColumns",
    "OrdinalId",
    "ordinal_columns",
    "proven_functions",
    "sheets_by_place",
]

MIN_ANCHORS = 2  # recorded ids that must sit at their header's place before any other is read


class OrdinalId(NamedTuple):
    """One id read from its place: the book as the table spells it, the column short name,
    the key the importer gives its sheet (``Book`` or ``Book@N``), and whether no window owns
    the book (a loose dataset: not an imported book, F-037)."""

    book: str
    column: str
    key: str
    loose: bool


class OrdinalColumns(NamedTuple):
    ids: Mapping[int, OrdinalId]


def proven_functions(b: bytes, table: ColumnIdTable) -> dict[int, FunctionPlot]:
    """The function plots of ``b`` by dataset id (F-1667), ``{}`` where the ids are not proven."""
    found = function_plots(b)
    if not found or not _anchors(table, [_split(h.name) for h in find_headers(b)]):
        return {}
    return {c: f for c, f in found.items() if c not in table.ids and c not in table.z_ids}


def sheets_by_place(b: bytes, table: ColumnIdTable, off_sheet: Mapping[int, str]) -> dict[int, str]:
    """The sheet key (``Book`` or ``Book@N``) of every id ``off_sheet`` holds as unproven (``""``),
    read from the name of the header at its place (F-1670); ``{}`` where the ids are not proven.
    Over the 559 files it reads, 23,196 of 23,196 ids another signal places name the same sheet."""
    open_ids = [cid for cid, sheet in off_sheet.items() if not sheet]
    if not open_ids:
        return {}
    headers = [_split(h.name) for h in find_headers(b)]
    if not _anchors(table, headers):
        return {}
    out = {}
    for cid in open_ids:
        book, _col, sheet = headers[cid - 1] if 0 < cid <= len(headers) else ("", "", "")
        if book:
            book = table.ids.get(cid, (book, ""))[0]
            out[cid] = f"{book}@{sheet}" if sheet else book
    return out


def _split(name: str) -> tuple[str, str, str]:
    base, _, sheet = name.partition("@")
    book, _, col = base.rpartition("_")
    return book, col, sheet


def _anchors(table: ColumnIdTable, headers: list[tuple[str, str, str]]) -> bool:
    """Whether the recorded ids prove the reading for this file (module docstring)."""
    hits = 0
    for cid, (book, col) in table.ids.items():
        if cid > len(headers):
            return False
        hb, hc, _sheet = headers[cid - 1]
        if (hb.casefold(), hc) != (book.casefold(), col):
            return False
        hits += 1
    return hits >= MIN_ANCHORS


@last_call
def ordinal_columns(b: bytes, table: ColumnIdTable) -> OrdinalColumns | None:
    """Every id the table does not hold, read from its header's place; ``None`` when the
    file's recorded ids do not prove the reading (module docstring)."""
    headers = [_split(h.name) for h in find_headers(b)]
    if not _anchors(table, headers):
        return None
    pages = opju_pages(b)
    bounds = [*pages, (len(b), "")]
    # a record that READS but whose id the table dropped is a conflict (poisoned): never placed
    claimed = {
        cid
        for (start, _n), (end, _m) in zip(bounds, bounds[1:], strict=False)
        for _off, cid, fields in column_id_records(b, start, end)
        if parse_column_record(b, fields - 1) is not None
    }
    spelled = {name.casefold(): name for _, name in iter_opju_windows(b)}
    loose = set(loose_books(b, dict.fromkeys(book for book, _c, _s in headers if book)))
    out: dict[int, OrdinalId] = {}
    for i, (book, col, sheet) in enumerate(headers):
        cid = i + 1
        if not book or cid in table.ids or cid in table.z_ids or cid in claimed:
            continue
        out[cid] = OrdinalId(
            spelled.get(book.casefold(), book),
            col,
            f"{book}@{sheet}" if sheet else book,
            book in loose,
        )
    return OrdinalColumns(out)
