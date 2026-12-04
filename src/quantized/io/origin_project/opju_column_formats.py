"""Which ``.opju`` columns Origin formats as a DATE (F-781).

A column's display format is the low nibble of byte 30 of its column record
(``opju_column_fixed``; F-571: 3 date, 2 time, 4 month, 5 day of week). The
record scan that maps a column id to ``(book, short name)`` is the one the
curve bindings use (``opju_figure_curves.column_id_table``); this module only
adds the format byte next to it and gives the answer only where it is
unambiguous. It reads and returns; nothing of the reader's output changes.

A format byte alone is NOT evidence. On the local corpus the low nibble reads 3
on 72 records of one Hc2 column holding -180 .. 180 and on a "Throughput"
column of 11 .. 94: a record found by the byte pattern is not always the record
of the column it was attributed to. So a column is returned only when

* every record that resolves to ``(book, name)`` holds exactly ``0x03`` (a
  date with no other display bits; the clean byte of every real date column of
  the corpus, 24 of 24), and
* at least one such record resolves to it.

The caller (``origin_dates``) additionally refuses the column unless every
number it holds is a plausible Origin day number: the format byte says "date",
the numbers say which epoch.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_column_fixed import record_prefix
from quantized.io.origin_project.opju_curve_token import column_id_records
from quantized.io.origin_project.opju_figure_curves import column_id_table, opju_pages

__all__ = ["opju_date_columns"]

_DATE_BYTE = 0x03


def opju_date_columns(raw: bytes) -> set[tuple[str, str]]:
    """``{(book page name, column short name)}`` of the columns whose every
    resolving record is a plain Date format (module docstring)."""
    pages = opju_pages(raw)
    table = column_id_table(raw, pages)
    bytes_seen: dict[tuple[str, str], set[int]] = {}
    bounds = [*pages, (len(raw), "")]
    for (start, _book), (end, _next) in zip(bounds, bounds[1:], strict=False):
        for off, cid, _fields in column_id_records(raw, start, end):
            name = table.ids.get(cid)
            got = record_prefix(raw, off) if name is not None else None
            if name is not None and got is not None:
                bytes_seen.setdefault(name, set()).add(got[0][30])
    return {k for k, seen in bytes_seen.items() if seen == {_DATE_BYTE}}
