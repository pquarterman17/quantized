"""Worksheet export: a table of named columns -> CSV, TSV or Excel (.xlsx).

Worksheet audit #8: the only full-sheet export was "consolidated CSV" (no
text columns, no masked rows, no units row), "Export XRD CSV" relabelled any
Y as intensity, and there was no ``.xlsx`` export at all. Origin's ASCII and
Excel export write the sheet as it stands: a Long Name row, a Units row, then
the data, every column in its own place, text columns included.

The frontend decides WHICH cells (the worksheet's own column order, the
selected rows, masked rows left out, a date X, categorical labels) and sends
them as :class:`ExportColumn` s; this module only lays them out, so the copy
on the clipboard and the file on disk cannot disagree about what a column
holds. The header shape is the one our own importers read back
(``_origin_ascii_header`` / ``_looks_like_units_row`` for CSV,
``io.excel`` for xlsx), so an export re-imports with the same names and
units (tests/test_io_table_export.py).

Pure ``io`` layer: no fastapi/pydantic imports; ``openpyxl`` (already the
xlsx reader's dependency) is imported only when an ``.xlsx`` is written.
"""

from __future__ import annotations

import csv
import io
import math
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime

from quantized.csv_safe import neutralize_formula, safe_comment_line
from quantized.heavy_import import heavy_imports
from quantized.io._delimiter_vote import COMMENT_CHARS
from quantized.io._header_units import _extract_units
from quantized.io.table_export_exact import keep_full_precision, write_row
from quantized.io.table_export_formulas import ExportFormula, live_formulas
from quantized.io.table_export_time import check_pattern, clock_text, excel_format
from quantized.io.table_looks import ExportLooks, apply_looks, apply_merges

__all__ = [
    "COLUMN_KINDS",
    "ExportColumn",
    "ExportFormula",
    "ExportNote",
    "ExportSheet",
    "format_delimited",
    "format_xlsx",
]

#: ``number`` cells are floats (``None``/NaN = blank); ``text`` cells strings;
#: ``datetime`` cells UTC epoch seconds, written as ``YYYY-MM-DD HH:MM:SS``
#: text in CSV/TSV and as real date cells in Excel; ``time`` cells are seconds since
#: midnight, written ``HH:MM:SS`` in CSV/TSV and as real time cells in Excel
#: (``io/table_export_time.py``).
COLUMN_KINDS = ("number", "text", "datetime", "time")

#: Excel's sheet-name rules: at most 31 characters, none of ``[]:*?/\``.
_SHEET_NAME_MAX = 31
_SHEET_BAD = str.maketrans({c: "_" for c in "[]:*?/\\"})
#: Excel's hard limits: rows per sheet, characters per cell.
_XLSX_MAX_ROWS = 1_048_576
_XLSX_MAX_CELL = 32_767
#: The author Excel shows on a cell note.
_NOTE_AUTHOR = "Quantized"
#: XML 1.0 forbids these control characters; openpyxl refuses to write them.
_XLSX_ILLEGAL = str.maketrans(
    {c: "\ufffd" for c in (*range(0x00, 0x09), 0x0B, 0x0C, *range(0x0E, 0x20))}
)


def _xlsx_text(text: str) -> str:
    """``text`` as an Excel cell: XML-illegal control characters (a NUL or
    form feed from a binary-ish import) become U+FFFD instead of 500ing the
    export, and a cell is cut at Excel's 32 767-character limit."""
    return text.translate(_XLSX_ILLEGAL)[:_XLSX_MAX_CELL]


@dataclass(frozen=True)
class ExportColumn:
    """One worksheet column: its Long Name, unit and cells (one per row)."""

    name: str
    unit: str
    kind: str
    cells: Sequence[float | str | None]
    #: The column's Comments cell (may hold line breaks). A "Comments" header row is written
    #: only when some column has one, so the app's default exports (which send none) are unchanged.
    comment: str = ""
    #: A ``datetime`` / ``time`` column's pattern from the closed lists of
    #: ``io/table_export_time.py``: the Excel number format of its cells. Empty: the default
    #: look (``yyyy-mm-dd hh:mm:ss`` / ``hh:mm:ss``).
    pattern: str = ""


@dataclass(frozen=True)
class ExportNote:
    """A cell note: ``row`` is the 0-based DATA row of the exported table (the writer adds the
    header rows above it) and ``col`` the 0-based exported column. Written as an Excel comment;
    CSV and TSV have no place for it."""

    row: int
    col: int
    text: str


@dataclass(frozen=True)
class ExportLabelRow:
    """One more header row (a user parameter such as Temperature): one text cell per exported
    column, written under the Comments row. ``name`` is the row's caption in the app and is not
    written, as the Units and Comments rows carry none."""

    name: str
    cells: Sequence[str]


@dataclass(frozen=True)
class ExportSheet:
    """One sheet: a name (the Excel tab) and its columns, left to right."""

    name: str
    columns: Sequence[ExportColumn]
    #: Lines written above the header rows, one per line (a CSV line as
    #: given, an Excel row with the text in its first cell) — the column-roles
    #: line of ``io/_column_marker.py``. Written only with ``header``: a
    #: headerless table has no header block for it to sit above.
    #: Empty for the app's own exports.
    preamble: Sequence[str] = ()
    #: Cell notes, written as ``.xlsx`` comments (ignored by CSV and TSV).
    notes: Sequence[ExportNote] = ()
    #: Cell formulas, written as ``.xlsx`` formulas (CSV, TSV and PDF write the values).
    formulas: Sequence[ExportFormula] = ()
    #: Fill, font colour, bold, italic, alignment (``io/table_looks.py``); ``.xlsx`` only.
    looks: ExportLooks | None = None
    #: Further header rows below the Comments row, in order (CSV, TSV, Excel and PDF). Empty for the
    #: app's default exports, which are then unchanged byte for byte.
    label_rows: Sequence[ExportLabelRow] = ()


def _check(sheet: ExportSheet) -> int:
    """The sheet's row count; raises ``ValueError`` on a malformed sheet."""
    if not sheet.columns:
        raise ValueError(f"sheet {sheet.name!r} has no columns to export")
    rows = {len(c.cells) for c in sheet.columns}
    if len(rows) != 1:
        raise ValueError(f"sheet {sheet.name!r}: columns have different row counts {sorted(rows)}")
    for n in sheet.notes:
        if not (0 <= n.row < next(iter(rows))) or not (0 <= n.col < len(sheet.columns)):
            raise ValueError(
                f"sheet {sheet.name!r}: a note points outside the table "
                f"(row {n.row}, column {n.col})"
            )
    for lr in sheet.label_rows:
        if len(lr.cells) != len(sheet.columns):
            raise ValueError(
                f"sheet {sheet.name!r}: label row {lr.name!r} has {len(lr.cells)} cells "
                f"for {len(sheet.columns)} columns"
            )
    if sheet.looks:
        sheet.looks.check(next(iter(rows)), len(sheet.columns))
    for c in sheet.columns:
        if c.kind not in COLUMN_KINDS:
            raise ValueError(f"column {c.name!r}: unknown kind {c.kind!r}")
        if c.kind == "number":
            _check_numeric(c)
        check_pattern(c.kind, c.pattern)
    return rows.pop()


def _check_numeric(column: ExportColumn) -> None:
    """A ``number`` column holds numbers or numeric text (``"1.5"``, parsed);
    any other string is refused, naming the first one, rather than written as
    a blank cell."""
    for r, v in enumerate(column.cells):
        if isinstance(v, str) and v.strip() and _parse(v) is None and not _is_nonfinite_text(v):
            raise ValueError(
                f"column {column.name!r}, row {r + 1}: {v!r} is not a number in a number column "
                "(set the column to text, or fix the cell)"
            )


def _parse(text: str) -> float | None:
    try:
        v = float(text)
    except ValueError:
        return None
    return v if math.isfinite(v) else None


def _is_nonfinite_text(text: str) -> bool:
    """``nan`` / ``inf`` text parses but is blank in a number column, as NaN is."""
    try:
        return not math.isfinite(float(text))
    except ValueError:
        return False


def _number(value: float | str | None) -> float | None:
    if value is None:
        return None
    if isinstance(value, str):
        return _parse(value) if value.strip() else None
    v = float(value)
    return v if math.isfinite(v) else None


def _number_text(value: float | str | None) -> str:
    v = _number(value)
    if v is None:
        return ""
    text = repr(v)  # shortest round-trip form
    return text[:-2] if text.endswith(".0") else text


def _stamp(value: float | str | None) -> datetime | None:
    v = _number(value)
    if v is None:
        return None
    try:
        return datetime.fromtimestamp(v, tz=UTC)
    except (OverflowError, OSError, ValueError):
        return None


def _date_text(value: float | str | None) -> str:
    stamp = _stamp(value)
    if stamp is None:
        return ""
    text = stamp.strftime("%Y-%m-%d %H:%M:%S")
    ms, sub_ms = divmod(stamp.microsecond, 1000)
    if sub_ms:  # keep the microseconds rather than truncate to milliseconds
        return f"{text}.{stamp.microsecond:06d}"
    return f"{text}.{ms:03d}" if ms else text


def _date_only(column: ExportColumn) -> bool:
    """Is every date in this datetime column at midnight UTC? Such a column is
    written as plain dates (``2024-03-28``), as it was most likely read from
    date-only text. The column does not record how it was read, so this is the
    rule: one value with a time of day keeps the full timestamp for the column."""
    if column.kind != "datetime":
        return False
    stamps = [_stamp(v) for v in column.cells]
    drawn = [t for t in stamps if t is not None]
    return bool(drawn) and all(
        (t.hour, t.minute, t.second, t.microsecond) == (0, 0, 0, 0) for t in drawn
    )


def _cell_text(column: ExportColumn, value: float | str | None, date_only: bool = False) -> str:
    if column.kind == "text":  # file-derived text: never a live formula
        return "" if value is None else neutralize_formula(str(value))
    if column.kind == "datetime":
        return _date_text(value)[:10] if date_only else _date_text(value)
    if column.kind == "time":
        return clock_text(_number(value))
    return _number_text(value)


def _lone_header(sheet: ExportSheet) -> str | None:
    """``"Name (unit)"`` for a one-column sheet with a unit and nothing else to
    say, when the importers split it back exactly. A units ROW under one name is
    read as the name (one cell is not evidence of a units row)."""
    column = sheet.columns[0]
    if len(sheet.columns) != 1 or not column.unit or column.comment or sheet.label_rows:
        return None
    joined = f"{column.name} ({column.unit})"
    return joined if _extract_units(joined) == (column.unit, column.name) else None


def _header_rows(sheet: ExportSheet) -> list[list[str]]:
    """The Long Name row, the Units row when any column has a unit, the Comments row
    when any column has a comment, then each label row."""
    lone = _lone_header(sheet)
    if lone:
        return [[neutralize_formula(lone)]]
    rows = [[neutralize_formula(c.name) for c in sheet.columns]]
    if any(c.unit for c in sheet.columns):
        rows.append([neutralize_formula(c.unit) for c in sheet.columns])
    if any(c.comment for c in sheet.columns):
        rows.append([neutralize_formula(c.comment) for c in sheet.columns])
    rows.extend([neutralize_formula(cell) for cell in lr.cells] for lr in sheet.label_rows)
    return rows


def format_delimited(sheet: ExportSheet, delimiter: str = ",", *, header: bool = True) -> str:
    """``sheet`` as CSV (``delimiter=","``) or TSV (``"\\t"``) text: the
    header rows (`_header_rows`) unless ``header`` is false, then the data.
    Cells are quoted only when they must be (``csv.QUOTE_MINIMAL``)."""
    if delimiter not in (",", "\t", ";"):
        raise ValueError(f"unsupported delimiter {delimiter!r}")
    n_rows = _check(sheet)
    out = io.StringIO()
    writer = csv.writer(out, delimiter=delimiter, lineterminator="\n")
    for line in sheet.preamble if header else ():
        out.write(safe_comment_line(line, delimiter) + "\n")  # carries file-derived text
    if header:
        rows = _header_rows(sheet)
        noted = -1  # the comments row's place: after the names and any units
        if any(col.comment for col in sheet.columns):
            noted = 1 + any(col.unit for col in sheet.columns)
        for i, row in enumerate(rows):
            if i == noted and row[0].lstrip().startswith(tuple(COMMENT_CHARS)):
                writer.writerow(row)  # a reader skips it, and keeps the names and units above
            else:
                write_row(out, writer, row, delimiter)
    only = [_date_only(c) for c in sheet.columns]
    started = False
    for r in range(n_rows):
        cols = zip(sheet.columns, only, strict=True)
        cells = [_cell_text(c, c.cells[r], d) for c, d in cols]
        started = started or any(cells)
        if started or len(cells) == 1:
            write_row(out, writer, cells, delimiter)
        else:  # blank rows above the data: every import skips them, and quoted they hid the header
            writer.writerow(cells)
    return out.getvalue()


def _sheet_title(name: str, taken: set[str]) -> str:
    base = (name.translate(_SHEET_BAD).strip("' ") or "Sheet")[:_SHEET_NAME_MAX]
    title, k = base, 2
    while title.lower() in taken or title.lower() == "history":  # reserved by Excel
        suffix = f" ({k})"
        title, k = base[: _SHEET_NAME_MAX - len(suffix)] + suffix, k + 1
    taken.add(title.lower())
    return title


def format_xlsx(sheets: Sequence[ExportSheet], *, header: bool = True) -> bytes:
    """``sheets`` as one Excel workbook, a tab per sheet, numbers as numbers
    and dates as date cells (shown ``yyyy-mm-dd hh:mm:ss``, UTC)."""
    if not sheets:
        raise ValueError("nothing to export")
    with heavy_imports("openpyxl"):  # the xlsx reader's own dependency (BUG-032)
        from openpyxl import Workbook
    with heavy_imports("openpyxl.comments"):
        from openpyxl.comments import Comment

    wb = Workbook()
    wb.remove(wb.active)
    taken: set[str] = set()
    for sheet in sheets:
        n_rows = _check(sheet)
        # Rows written above the data: none without a header, else the preamble
        # and the Long Name row (+ the Units row when a column has a unit).
        above = len(sheet.preamble) + len(_header_rows(sheet)) if header else 0
        if n_rows + above > _XLSX_MAX_ROWS:
            raise ValueError(
                f"sheet {sheet.name!r} has {n_rows} rows; an Excel sheet holds at most "
                f"{_XLSX_MAX_ROWS - above} data rows -- export CSV instead"
            )
        ws = wb.create_sheet(_sheet_title(sheet.name, taken))
        for line in sheet.preamble if header else ():
            ws.append([_xlsx_text(neutralize_formula(line))])
        if header:
            for row in _header_rows(sheet):
                ws.append([_xlsx_text(cell) for cell in row])
        first = ws.max_row + 1 if header else 1
        for r in range(n_rows):
            ws.append([_xlsx_cell(c, c.cells[r]) for c in sheet.columns])
        for n in sheet.notes:  # the cell its data landed in, below the header rows
            cell = ws.cell(row=first + n.row, column=n.col + 1)
            cell.comment = Comment(_xlsx_text(n.text), _NOTE_AUTHOR)
        # A real formula in the cell its value would be: the header rows shift every row number.
        merges = sheet.looks.merges if sheet.looks else ()
        for fx, text in live_formulas(sheet.formulas, sheet.columns, merges, first - 1):
            ws.cell(row=first + fx.row, column=fx.col + 1).value = text
        if sheet.looks:
            with heavy_imports("openpyxl", "openpyxl.styles"):
                from openpyxl import styles
            apply_looks(ws, sheet.looks, first, n_rows, len(sheet.columns), styles)
        for k, c in enumerate(sheet.columns, start=1):
            if c.kind in ("datetime", "time"):
                for row_cells in ws.iter_rows(min_row=first, min_col=k, max_col=k):
                    row_cells[0].number_format = excel_format(c.kind, c.pattern)
        if sheet.looks and sheet.looks.merges:
            apply_merges(ws, sheet.looks, first)
    for ws in wb.worksheets:
        keep_full_precision(ws)  # last: everything above reads the cells as numbers
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _xlsx_cell(column: ExportColumn, value: float | str | None) -> float | str | datetime | None:
    if column.kind == "text":  # openpyxl writes a leading "=" as a formula
        return None if value is None or value == "" else _xlsx_text(neutralize_formula(str(value)))
    if column.kind == "datetime":
        stamp = _stamp(value)
        return None if stamp is None else stamp.replace(tzinfo=None)  # Excel has no zones
    if column.kind == "time":
        number = _number(value)
        return None if number is None else number / 86400.0  # a time of day is a fraction of a day
    return _number(value)
