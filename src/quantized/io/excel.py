"""Excel ``.xlsx`` parser. Port of MATLAB parser.importExcel (via openpyxl).

Reads a sheet's cell grid, detects the header + data-start rows from a numeric
shadow matrix, and (by default) takes the first column as the x-axis. Mirrors
importExcel's logic; the cell grid replaces MATLAB's ``readcell``.
"""

from __future__ import annotations

import dataclasses
import datetime as dt
import re
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Sequence
from pathlib import Path
from typing import Any

import numpy as np
import openpyxl
from openpyxl.packaging.relationship import get_dependents
from openpyxl.utils.exceptions import InvalidFileException

from quantized.datastruct import DataStruct
from quantized.io._column_marker import apply_marker, find_marker
from quantized.io._date_columns import describe_date_columns
from quantized.io._delimited_layout import (
    _is_data_cell,
    _looks_like_units_row,
    _to_float,
    _walk_back_gappy_rows,
)
from quantized.io._excel_cells import has_formulas, times_to_seconds, uncached_formulas
from quantized.io._origin_ascii_header import origin_ascii_rows
from quantized.io.base import CORRUPT_ARCHIVE_ERRORS, resolve_column
from quantized.io.delimited import _extract_units

__all__ = ["import_excel", "import_grid", "read_sheet", "sheet_titles"]

# Hostile-input bounds (security audit 2026-10-01). openpyxl pads every row out
# to the sheet's widest column and yields every empty row before the last one, so
# a few-KB workbook with one far-away cell expands to rows x columns cells; 2**25
# is ~4x the 1M x 8 import envelope. Parts other than streamed worksheets are
# parsed whole, so their uncompressed size is capped like a .brml scan document.
MAX_CELLS = 1 << 25
MAX_PART_BYTES = 256 << 20
_UNREADABLE: tuple[type[Exception], ...] = (
    *CORRUPT_ARCHIVE_ERRORS, InvalidFileException, OSError, TypeError,
)
_DAMAGED_XML: tuple[type[Exception], ...] = (*CORRUPT_ARCHIVE_ERRORS, ET.ParseError)
_MANIFEST = "[Content_Types].xml"
_SHEET_PART = re.compile(r"xl/worksheets/[^/]+\.xml")
_WORKSHEET_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"


def _cell_to_float(value: Any, text_numbers: bool = False) -> float:
    """A cell's number; NaN for anything else. ``text_numbers`` also reads a
    numeric TEXT cell (only used when the sheet has no real number at all)."""
    if isinstance(value, bool):  # bool is an int subclass — not data
        return float("nan")
    if isinstance(value, (int, float)):
        return float(value)
    if text_numbers and isinstance(value, str):
        return _to_float(value)
    return float("nan")


def _is_datetime(value: Any) -> bool:
    return isinstance(value, (dt.datetime, dt.date))


def _epoch(value: dt.date) -> float:
    """A date/time cell as UTC epoch seconds (the CSV reader's convention)."""
    stamp = value if isinstance(value, dt.datetime) else dt.datetime(*value.timetuple()[:3])
    if stamp.tzinfo is None:
        stamp = stamp.replace(tzinfo=dt.UTC)
    return stamp.timestamp()


def _cell_token(value: Any, text_numbers: bool = False) -> str:
    """A cell as the text token ``_walk_back_gappy_rows`` classifies.

    The sheet is typed, so only a real number is data: a text cell that
    merely LOOKS numeric (a ``"2019"`` year header) or a date is mapped to a
    placeholder that is neither a number nor a missing-value spelling --
    unless ``text_numbers`` (the sheet holds numbers only as text).
    """
    if value is None:
        return ""
    if not isinstance(value, bool) and isinstance(value, (int, float)):
        return repr(float(value))
    if isinstance(value, str) and (text_numbers or not _is_data_cell(value.strip())):
        return value
    return "#text"


def _row_width(row: Sequence[Any]) -> int:
    end = len(row)
    while end and row[end - 1] is None:
        end -= 1
    return end


def _units_row(grid: list[list[Any]], scores: list[float], first_data: int, n_cols: int) -> bool:
    """Is the row above ``first_data`` a units row under a header (the CSV
    reader's ``_looks_like_units_row`` rule, header at least as wide)?"""
    if first_data < 2 or scores[first_data - 1] >= 0.5 or scores[first_data - 2] >= 0.5:
        return False
    head, units = grid[first_data - 2], grid[first_data - 1]
    if _row_width(head) < _row_width(units):
        return False
    tokens = ["" if v is None else str(v) for v in units[: _row_width(units)]]
    return _looks_like_units_row(tokens, n_cols)


def _text_cell(value: Any) -> str:
    """A cell as display text: blank for empty, ISO 8601 for a date/time
    (the form CSV import and the worksheet read back as a date)."""
    if value is None:
        return ""
    if isinstance(value, dt.datetime):
        return value.isoformat(sep=" ")
    if isinstance(value, dt.date):
        return value.isoformat()
    return str(value).strip()


def _header_str(value: Any, col: int) -> str:
    if isinstance(value, str):
        return value.strip()
    if not isinstance(value, bool) and isinstance(value, (int, float)):
        return str(value)
    return f"Col{col + 1}"


def _worksheet_parts(zf: zipfile.ZipFile) -> set[str]:
    """The ``xl/worksheets/*.xml`` parts ``[Content_Types].xml`` declares as
    worksheets and as nothing else.

    Only these are streamed. A folder name proves nothing (a worksheet's own
    ``.rels`` sits under ``xl/worksheets/`` and is parsed whole), and neither
    does a declaration alone: any other part may be read whole. ``Override``
    is matched by local name, in any namespace, as openpyxl matches it."""
    try:
        root = ET.fromstring(zf.read(_MANIFEST))  # noqa: S314 (size checked first)
    except (KeyError, ET.ParseError):
        return set()
    declared: dict[str, set[str]] = {}
    for el in root.iter():
        if el.tag.rsplit("}", 1)[-1] == "Override":
            part = str(el.get("PartName", "")).lstrip("/")
            declared.setdefault(part.lower(), set()).add(str(el.get("ContentType")))
    return {
        name
        for name in zf.namelist()
        if _SHEET_PART.fullmatch(name) and declared.get(name.lower()) == {_WORKSHEET_TYPE}
    }


def _read_whole(zf: zipfile.ZipFile, candidates: set[str]) -> set[str]:
    """The ``candidates`` some ``.rels`` within the cap names as other than a
    worksheet (chartsheet, drawing, external link): openpyxl reads those whole."""
    found: set[str] = set()
    for info in zf.infolist():
        if not info.filename.endswith(".rels") or info.file_size > MAX_PART_BYTES:
            continue  # an oversized one is refused by the size check itself
        try:
            rels = get_dependents(zf, info.filename)
        except Exception:  # openpyxl reads it the same way, so cannot follow it
            continue
        for rel in rels:
            kind = str(rel.Type)
            sheet = kind.endswith("/worksheet") and "chartsheet" not in kind
            if rel.Target in candidates and not sheet:
                found.add(rel.Target)
    return found


def _check_parts(path: Path) -> None:
    """Refuse a non-worksheet part whose uncompressed size passes the cap."""
    if not zipfile.is_zipfile(path):
        return  # openpyxl reports a non-ZIP file below
    with zipfile.ZipFile(path) as zf:
        infos = zf.infolist()
        # The manifest is checked before it is read to find the worksheets.
        infos.sort(key=lambda info: info.filename != _MANIFEST)
        streamed: set[str] | None = None
        for info in infos:
            if streamed is None and info.filename != _MANIFEST:
                declared = _worksheet_parts(zf)
                streamed = declared - _read_whole(zf, declared)
            if streamed is not None and info.filename in streamed:
                continue
            if info.file_size > MAX_PART_BYTES:
                raise ValueError(
                    f"{path.name}: part {info.filename!r} is {info.file_size} bytes "
                    f"uncompressed (limit {MAX_PART_BYTES})"
                )


def _read_grid(worksheet: Any, name: str, max_rows: int | None = None) -> list[list[Any]]:
    """The sheet's cells as rows with trailing blanks trimmed (the first
    ``max_rows`` only, when given).

    The ``<dimension>`` tag is ignored: openpyxl pads every row to its width,
    and a wrong ``A1:XFD...`` tag would refuse a 2-column sheet past ~2,048
    rows. Two counts stay under ``MAX_CELLS``: the cells read (each row at
    least one, so a run of missing rows counts), and rows x widest trimmed
    row, the grid the import pads them to."""
    worksheet.reset_dimensions()
    grid: list[list[Any]] = []
    scanned = 0
    width = 1
    for row in worksheet.iter_rows(values_only=True):
        if max_rows is not None and len(grid) >= max_rows:
            break
        scanned += max(1, len(row))
        end = len(row)
        while end and row[end - 1] is None:
            end -= 1
        width = max(width, end)
        if scanned > MAX_CELLS or (len(grid) + 1) * width > MAX_CELLS:
            raise ValueError(f"{name}: sheet spans more than {MAX_CELLS} cells")
        grid.append(list(row[:end]))
    return grid


def _open_workbook(path: Path, handle: Any) -> Any:
    """``openpyxl``'s read-only workbook on ``handle``, behind the part-size check."""
    try:
        _check_parts(path)
        return openpyxl.load_workbook(
            handle, data_only=True, read_only=True, keep_links=False  # links are read whole
        )
    except _UNREADABLE as exc:
        # An empty / non-ZIP / truncated / damaged .xlsx raises BadZipFile,
        # InvalidFileException, zlib or XML errors (none a ValueError) ->
        # would 500 the import route. Reject cleanly instead.
        raise ValueError(f"{path.name} is not a readable .xlsx workbook: {exc}") from exc


def sheet_titles(path: Path) -> list[str]:
    """Every worksheet's title, in workbook order (no cell is read)."""
    with path.open("rb") as handle:
        workbook = _open_workbook(path, handle)
        try:
            return [str(ws.title) for ws in workbook.worksheets]
        finally:
            workbook.close()


def read_sheet(
    path: Path, sheet: int | str = 0, *, max_rows: int | None = None
) -> tuple[str, list[list[Any]]]:
    """A sheet's title and bounded rows (``_read_grid``), behind the part-size
    check. The one way any parser reads a workbook (``io/sims.py`` too).

    Raises ``ValueError`` for an unreadable, damaged or over-cap workbook."""
    # We own the OS handle: openpyxl leaves its archive open when it raises
    # mid-load or mid-stream, and on Windows an open handle makes the upload
    # route's temp-dir cleanup fail, turning a clean 422 into a 500.
    with path.open("rb") as handle:
        workbook = _open_workbook(path, handle)
        try:
            worksheet = workbook[sheet] if isinstance(sheet, str) else workbook.worksheets[sheet]
            return worksheet.title, _read_grid(worksheet, path.name, max_rows)
        except CORRUPT_ARCHIVE_ERRORS as exc:  # the worksheet is streamed: damage shows up here
            raise ValueError(f"{path.name}: damaged worksheet data ({exc})") from exc
        finally:
            workbook.close()


def _lost_formulas(path: Path, title: str) -> int:
    """``uncached_formulas`` of the worksheet called ``title``."""
    with path.open("rb") as handle:
        workbook = _open_workbook(path, handle)
        try:
            with workbook[title]._get_source() as part:  # noqa: SLF001 (no public accessor)
                return uncached_formulas(part)
        except _DAMAGED_XML as exc:
            raise ValueError(f"{path.name}: damaged worksheet data ({exc})") from exc
        finally:
            workbook.close()


def import_excel(
    filepath: str | Path,
    *,
    sheet: int | str = 0,
    time_column: int | str = 0,
    data_columns: Sequence[int | str] | None = None,
) -> DataStruct:
    """Import an ``.xlsx`` sheet (first column = x-axis by default)."""
    path = Path(filepath)
    sheet_name, grid = read_sheet(path, sheet)
    # A workbook written by a script holds formulas with no saved result; they
    # read as blank, so the column would vanish without a word.
    lost = _lost_formulas(path, sheet_name) if has_formulas(path) else 0
    note = (
        f"{lost} formula cell(s) have no saved result and were read as blank; "
        "open the workbook in Excel and save it to include them."
    )
    try:
        data = import_grid(
            path, sheet_name, grid, time_column=time_column, data_columns=data_columns
        )
    except ValueError as exc:
        if not lost:
            raise
        raise ValueError(f"{exc}. {note}") from exc
    if not lost:
        return data
    notes = [*data.metadata.get("notes", []), note]
    return dataclasses.replace(data, metadata={**data.metadata, "notes": notes})


def import_grid(
    path: Path,
    sheet_name: str,
    grid: list[list[Any]],
    *,
    time_column: int | str = 0,
    data_columns: Sequence[int | str] | None = None,
    parser_name: str = "import_excel",
) -> DataStruct:
    """A sheet's cell grid (None = blank; numbers, bools, str, date/datetime)
    as a DataStruct. Shared by the ``.xlsx`` and legacy ``.xls`` readers."""
    grid = [list(r) for r in grid]
    # A converted Origin book's column-roles line (io/_column_marker.py) sits
    # alone in A1; it is not part of the table, so it goes before the layout.
    # Only a row holding NOTHING else is the marker row: a header cell in B1
    # beside a look-alike A1 must never be dropped with it.
    first = grid[0][0] if grid and grid[0] else None
    alone = bool(grid) and all(v is None or v == "" for v in grid[0][1:])
    marker = find_marker([first]) if isinstance(first, str) and alone else None
    if marker is not None:
        grid = grid[1:]
    while grid and all(v is None for v in grid[-1]):
        grid.pop()
    if not grid:
        raise ValueError(f"sheet has no data: {path.name}")
    n_cols = max(len(r) for r in grid)
    grid = [r + [None] * (n_cols - len(r)) for r in grid]
    while n_cols > 0 and all(row[n_cols - 1] is None for row in grid):
        n_cols -= 1
        grid = [row[:n_cols] for row in grid]
    # Leading blank columns too: a table that starts in column B otherwise
    # took the empty column A as its x axis (all NaN, nothing plots).
    lead = 0
    while lead < n_cols - 1 and all(row[lead] is None for row in grid):
        lead += 1
    if lead:
        grid = [row[lead:] for row in grid]
        n_cols -= lead
    # Numbers typed in as text count only when the sheet has no real number.
    # Asked before time cells become seconds: a clock column is not a number.
    text_numbers = not any(
        not isinstance(v, bool) and isinstance(v, (int, float)) for row in grid for v in row
    )
    time_cols = times_to_seconds(grid)
    num_mat = np.array(
        [[_cell_to_float(v, text_numbers) for v in row] for row in grid], dtype=float
    )
    dates = np.array([[_is_datetime(v) for v in row] for row in grid], dtype=bool)
    present = ~np.isnan(num_mat) | dates
    scores = [
        (float(np.count_nonzero(present[i])) / n_cols) if n_cols else 0.0
        for i in range(len(grid))
    ]
    first_data = next((i for i, s in enumerate(scores) if s > 0.5), -1)
    if first_data < 0:
        # Never more than half numeric (a text column beside one value
        # column): the data starts at the first half-numeric row, so the
        # header above it is still read.
        first_data = next((i for i, s in enumerate(scores) if s >= 0.5), 0)
    else:
        # A 2-column row with one blank cell scores exactly 0.5, so leading
        # gappy data rows (and the header above them) were dropped silently.
        # Same positive-evidence walk-back the delimited parser uses.
        tokens = [[_cell_token(v, text_numbers) for v in row] for row in grid[: first_data + 1]]
        first_data = _walk_back_gappy_rows(tokens, first_data)
    units_row = first_data - 1 if _units_row(grid, scores, first_data, n_cols) else -1
    # Origin's Long Name / Units / Comments rows (worksheet audit #11): the
    # rule CSV import already applies (`_origin_ascii_header`). Read alone,
    # the Comments row was taken for the names and every unit was lost.
    head_text = [[_text_cell(v) for v in row] for row in grid[:first_data]]
    origin = origin_ascii_rows(head_text, first_data, n_cols)
    comments_row = -1
    if origin is not None:
        header_row, units_row, comments_row = origin
    elif units_row >= 0:
        header_row = units_row - 1
    else:
        header_row = first_data - 1 if first_data >= 1 and scores[first_data - 1] < 0.5 else -1

    if header_row >= 0:
        col_headers = [_header_str(grid[header_row][c], c) for c in range(n_cols)]
    else:
        col_headers = [f"Col{c + 1}" for c in range(n_cols)]
    row_units = [
        "" if units_row < 0 or v is None else re.sub(r"^\s*[(\[](.*?)[)\]]\s*$", r"\1", str(v))
        for v in (grid[units_row] if units_row >= 0 else [None] * n_cols)
    ]

    keep = [i for i in range(first_data, len(grid)) if present[i].any()]
    data = num_mat[keep]
    if data.shape[0] == 0:
        raise ValueError(f"no numeric data rows in {path.name}")
    n_rows = data.shape[0]

    if isinstance(time_column, int) and time_column < 0:
        time_idx = -1
    else:
        time_idx = resolve_column(time_column, col_headers)
    time_vec = np.arange(1, n_rows + 1, dtype=float) if time_idx < 0 else data[:, time_idx]
    time_is_datetime = time_idx >= 0 and bool(dates[keep, time_idx].mean() >= 0.8)
    # A text first column (sample names) is not an axis: index the rows and
    # keep the names as text, rather than an all-NaN x with the names gone.
    if (
        time_column == 0
        and time_idx >= 0
        and not time_is_datetime
        and not np.isfinite(time_vec).any()
        and any(isinstance(grid[i][time_idx], str) for i in keep)
    ):
        time_idx, time_vec = -1, np.arange(1, n_rows + 1, dtype=float)
    if time_is_datetime:
        time_vec = np.array(
            [_epoch(grid[i][time_idx]) if dates[i, time_idx] else np.nan for i in keep],
            dtype=float,
        )

    # A second date column (real date cells) is a date channel, by the X column's own rule.
    date_cols = {c for c in range(n_cols) if c != time_idx and dates[keep, c].mean() >= 0.8}
    for c in date_cols:
        data[:, c] = [_epoch(grid[i][c]) if dates[i, c] else np.nan for i in keep]

    if data_columns is None:
        candidates = [c for c in range(n_cols) if c != time_idx]
        data_idx = [
            c for c in candidates if (np.count_nonzero(~np.isnan(data[:, c])) / n_rows) > 0.1
        ]
    else:
        data_idx = [resolve_column(s, col_headers) for s in data_columns]
    if not data_idx:
        raise ValueError(f"no valid data columns in {path.name}")

    labels: list[str] = []
    units: list[str] = []
    for c in data_idx:
        unit, label = _extract_units(col_headers[c])
        labels.append(label)
        units.append("s" if c in time_cols else row_units[c] or unit)

    if time_idx >= 0:
        x_unit, x_name = _extract_units(col_headers[time_idx])
        x_unit = row_units[time_idx] or x_unit
        if not x_name:
            x_name = col_headers[time_idx]
        if time_idx in time_cols:
            x_unit = "s"
    else:
        x_name, x_unit = "Sample Index", ""

    metadata: dict[str, Any] = {
        "source": str(path),
        "parser_name": parser_name,
        "x_column_name": x_name,
        "x_column_unit": x_unit,
        "sheet_name": sheet_name,
        "all_column_names": col_headers,
    }
    if time_is_datetime:
        metadata.update({"time_is_datetime": True, "time_timezone": "UTC"})
    date_notes: list[str] = []
    describe_date_columns(date_cols, data_idx, labels, metadata, date_notes)
    if date_notes:
        metadata["notes"] = date_notes
    # Text columns are kept as text, as CSV import keeps
    # them (`text_columns`), not dropped with no word (audit #11). A column
    # is text when most of its filled cells are not numbers -- a sparse
    # NUMERIC column stays out, as before, rather than turning into text.
    text_columns: dict[str, list[str]] = {}
    for c in range(n_cols):
        if c == time_idx or c in data_idx:
            continue
        cells = [_text_cell(grid[i][c]) for i in keep]
        filled = sum(1 for t in cells if t)
        if filled and 2 * int(np.count_nonzero(np.isfinite(data[:, c]))) < filled:
            text_columns[col_headers[c]] = cells
    if text_columns:
        metadata["text_columns"] = text_columns
    if comments_row >= 0:  # kept, as CSV import keeps it: one searchable comment line
        cells = [_text_cell(v) for v in grid[comments_row][:n_cols]]
        metadata["comments"] = ["\t".join(cells).rstrip("\t")]
    if marker is not None:
        apply_marker(metadata, labels, marker)
    return DataStruct.create(
        time_vec, data[:, data_idx], labels=labels, units=units, metadata=metadata
    )
