"""Cell-level rules the Excel readers share: elapsed/clock times and formulas
that were saved without a result.

Pure layer.
"""

from __future__ import annotations

import datetime as dt
import zipfile
from collections.abc import Sequence
from pathlib import Path
from typing import Any

__all__ = ["has_formulas", "times_to_seconds", "uncached_formulas"]


def times_to_seconds(grid: list[list[Any]]) -> set[int]:
    """Replace time-of-day and duration cells with seconds, in place; returns
    the columns that held one. A time of day counts from midnight."""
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


def uncached_formulas(
    values: Sequence[Sequence[Any]], formulas: Sequence[Sequence[Any]]
) -> int:
    """Cells that hold a formula in ``formulas`` but no result in ``values``."""
    count = 0
    for i, row in enumerate(formulas):
        have = values[i] if i < len(values) else []
        for c, cell in enumerate(row):
            if cell is not None and (c >= len(have) or have[c] is None):
                count += 1
    return count
