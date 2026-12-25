"""Cell-level rules the Excel readers share: elapsed/clock times and formulas
that were saved without a result.

Pure layer.
"""

from __future__ import annotations

import datetime as dt
import xml.etree.ElementTree as ET
import zipfile
from collections.abc import Container
from pathlib import Path
from typing import IO, Any

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "has_formulas",
    "is_date_column",
    "sparse_columns_note",
    "times_to_seconds",
    "uncached_formulas",
]


def _elapsed(value: dt.datetime) -> dt.timedelta | None:
    """The duration a date cell stands for, when it is within 1000 days of the
    workbook's day zero (1899-12-30/31, or 1904-01-01), else None."""
    if value.year == 1904 or 1905 <= value.year <= 1906:
        return value - dt.datetime(1904, 1, 1)
    # Excel's phantom 1900-02-29: serials below 60 count from a day later.
    zero = dt.datetime(1899, 12, 31 if value < dt.datetime(1900, 3, 1) else 30)
    days = value - zero
    return days if dt.timedelta(0) <= days < dt.timedelta(days=1000) else None


def _whole_elapsed_columns(grid: list[list[Any]]) -> None:
    """An elapsed time under a plain time format reads as a time of day below
    24 h and as a date near Excel's day zero from there on. A column that mixes
    the two is one elapsed column: turn its dates into durations, in place."""
    clock = {c for row in grid for c, v in enumerate(row) if isinstance(v, dt.time)}
    for c in clock:
        stamps = [
            (row, _elapsed(row[c]))
            for row in grid
            if c < len(row) and isinstance(row[c], dt.datetime)
        ]
        if all(span is not None for _, span in stamps):
            for row, span in stamps:
                row[c] = span


def times_to_seconds(grid: list[list[Any]]) -> set[int]:
    """Replace time-of-day and duration cells with seconds, in place; returns
    the columns that held one. A time of day counts from midnight."""
    _whole_elapsed_columns(grid)
    cols: set[int] = set()
    for row in grid:
        for c, value in enumerate(row):
            if isinstance(value, dt.timedelta):
                row[c] = value.total_seconds()
            elif isinstance(value, dt.time):
                seconds = value.hour * 3600 + value.minute * 60 + value.second
                row[c] = seconds + value.microsecond / 1e6
            else:
                continue
            cols.add(c)
    return cols


def is_date_column(cells: list[Any]) -> bool:
    """Is a column of sheet cells a date column? The delimited reader's rule
    (``_date_column``): at least 80% of its rows are dates, or every filled one
    is, so a date column with blank cells keeps its dates."""
    dates = [isinstance(v, dt.date) for v in cells]
    if not any(dates):
        return False
    if sum(dates) >= 0.8 * len(cells):
        return True
    blank = [v is None or (isinstance(v, str) and not v.strip()) for v in cells]
    return all(d or b for d, b in zip(dates, blank, strict=True))


def has_formulas(path: Path) -> bool:
    """A cheap byte scan of the worksheet parts for a formula element."""
    if not zipfile.is_zipfile(path):
        return False
    with zipfile.ZipFile(path) as zf:
        for name in zf.namelist():
            if not (name.startswith("xl/worksheets/") and name.endswith(".xml")):
                continue
            with zf.open(name) as part:
                tail = b""
                while chunk := part.read(1 << 20):
                    data = tail + chunk
                    if b"<f>" in data or b"<f " in data:
                        return True
                    tail = data[-3:]
    return False


def uncached_formulas(sheet_xml: IO[bytes]) -> int:
    """Formula cells in a worksheet part that were saved without a result (a
    script wrote the workbook and nothing has calculated it).

    A ``t="str"`` cell with an empty ``<v>`` is a saved result: Excel's form of
    ``=IF(..., "")``. A value reader reports both as blank, so only the XML can
    tell them apart."""
    count = 0
    for _, element in ET.iterparse(sheet_xml):  # noqa: S314 (openpyxl parsed it first)
        tag = element.tag.rsplit("}", 1)[-1]
        if tag == "c":
            children = {child.tag.rsplit("}", 1)[-1]: child for child in element}
            value = children.get("v")
            if "f" in children and element.get("t") != "str":
                count += value is None or not value.text
        if tag in ("c", "row"):
            element.clear()
    return count


def sparse_columns_note(
    headers: list[str], data: NDArray[np.float64], used: set[int], text: Container[str]
) -> list[str]:
    """Names the columns with numbers in too few rows to be a channel, so none is dropped silently."""
    left_out = [
        f"'{name}'"
        for c, name in enumerate(headers)
        if c not in used and name not in text and np.isfinite(data[:, c]).any()
    ]
    if not left_out:
        return []
    return [f"Not imported (numbers in 10% of rows or fewer): {', '.join(left_out)}."]
