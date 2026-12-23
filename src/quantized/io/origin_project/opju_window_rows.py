"""Which rows a ``.opju`` column really has: its window record, not its header.

A column's storage header (``opju_blocks``) holds a first and an end row
(``0x1D`` / ``0x21``). Usually that is Origin's display range ("Set as
Begin / End"), but it is also where an operation on a row range leaves ITS
range: an NLFit on rows 3 to 8 with no recalculation saves ``2 / 8`` there.
Origin reloads that pair as is and drops it as soon as the sheet is shown,
so all the rows are still the column's. Cutting at the header blanked or
dropped them (100 rows kept 11 after a fit on rows 45 to 55).

The column's property record in the worksheet window (the block
``opju_label_place.property_blocks`` finds) keeps the true range: u32 at 7
is the 0-based begin, u32 at 11 the end. Specimens made with Origin 2026b
(begin, end, both, then a fit on another range over them) all reload as that
pair; in the public corpus it equals the header for every one of the 44,683
columns with a record.

The record is bound by its book page, its sheet header's number (the ``@N``
of the dataset name) and its short name, which the record cuts at 11
characters. An end of 0 (empty and most report-sheet columns) says nothing,
so the header stands. A narrowed header with no record to check it against
is marked ``range_unproven``: the reader keeps its stored cells.
"""

from __future__ import annotations

import re
from bisect import bisect_right
from dataclasses import replace

from quantized.io.origin_project.opju_blocks import DatasetHeader, rle_expand
from quantized.io.origin_project.opju_embedded_pages import span_pages
from quantized.io.origin_project.opju_label_place import property_blocks
from quantized.io.origin_project.opju_sheet_segments import SHEET_MARK
from quantized.io.origin_project.sheet_names import sheet_header
from quantized.io.origin_project.tree_opju import iter_opju_windows

__all__ = ["with_window_rows"]

_BEGIN, _END, _NAME = 7, 11, 0x12
_NAME_CUT = 11
_DATASET = re.compile(r"([^_]+)_(.+?)(?:@(\d+))?")

_Sheet = tuple[str, int]  # book, sheet number
_Rows = dict[str, set[tuple[int, int]]]  # record name -> the (begin, end) pairs seen


def _window_rows(b: bytes, pages: list[tuple[int, str]]) -> dict[_Sheet, _Rows]:
    starts = [p for p, _ in pages]
    marks: list[tuple[int, int]] = []
    for m in SHEET_MARK.finditer(b):
        header = sheet_header(b, m.start())
        if header is not None:
            marks.append((m.start(), header[0]))
    at = [p for p, _ in marks]
    out: dict[_Sheet, _Rows] = {}
    for s, e in property_blocks(b):
        record = rle_expand(b, s, e - s, 519)
        page = bisect_right(starts, s) - 1
        mark = bisect_right(at, s) - 1
        if record is None or page < 0 or mark < 0 or at[mark] < starts[page]:
            continue
        name = record[_NAME : record.find(b"\x00", _NAME)].decode("latin1")
        rows = (
            int.from_bytes(record[_BEGIN : _BEGIN + 4], "little"),
            int.from_bytes(record[_END : _END + 4], "little"),
        )
        out.setdefault((pages[page][1], marks[mark][1]), {}).setdefault(name, set()).add(rows)
    return out


def with_window_rows(b: bytes, headers: list[DatasetHeader]) -> list[DatasetHeader]:
    """``headers`` with each column's rows taken from its window record. A
    stream with no window pages (a packed fit page) is returned unchanged."""
    pages = span_pages(b, iter_opju_windows(b))
    if not pages:
        return headers
    records = _window_rows(b, pages)
    parsed = [_DATASET.fullmatch(h.name) for h in headers]
    cut: dict[tuple[_Sheet, str], int] = {}  # how many columns share a cut name
    for m in parsed:
        if m and len(m[2]) > _NAME_CUT:
            key = ((m[1], int(m[3] or 1)), m[2][:_NAME_CUT])
            cut[key] = cut.get(key, 0) + 1
    out: list[DatasetHeader] = []
    for h, m in zip(headers, parsed, strict=True):
        if m is None:
            out.append(h)
            continue
        sheet, col = (m[1], int(m[3] or 1)), m[2]
        names = records.get(sheet, {})
        rows = names.get(col)
        if rows is None and len(col) > _NAME_CUT and cut[(sheet, col[:_NAME_CUT])] == 1:
            rows = names.get(col[:_NAME_CUT])
        if rows is None or len(rows) != 1:
            narrow = h.first_row > 0 or h.used_rows < h.total_rows
            out.append(replace(h, range_unproven=narrow))
            continue
        begin, end = next(iter(rows))
        if end:
            h = replace(h, first_row=min(begin, h.total_rows), used_rows=min(end, h.total_rows))
        out.append(h)
    return out
