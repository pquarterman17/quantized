"""Date and time-of-day columns in the Origin ``.ogs`` export (``io/origin.py``).

A date column (``metadata.time_is_datetime``, ``time_columns``) holds UTC epoch seconds; a clock
column holds seconds since midnight (``calc.axis_dates``). The paired CSV used to write those
numbers as they are, so Origin read ``1772368000`` and drew a number line. Now:

* the CSV writes the cells as ISO 8601 text, ``YYYY-MM-DD HH:MM:SS`` (``YYYY-MM-DD`` when every
  value is midnight, ``HH:MM:SS`` for a clock; a fraction, to the microsecond, only when there is
  one; the same text ``io/table_export`` writes, which this app's importers read back as dates);
* the script sets the column's Format after the import, ``wks.colN.format = 3`` (Date) or ``2``
  (Time): the low nibble of the column record, ``docs/origin_re/DECODE_LEDGER.md`` F-571, and
  LabTalk's own ``wks.col.format`` list;
* the graph's typed limits on a date axis are written as Origin day numbers (Julian day,
  1970-01-01 is 2440587.0, F-782; a clock as a fraction of a day), as the data is a date there now.

NOT VERIFIED in Origin (no session may be started from this lane): that ``impASC`` reads the ISO
text as a Date column on its own, and that ``wks.colN.format = 3`` on a text column that it did
not convert reads the text as dates. A column Origin leaves as text is a visible text column, never
a wrong number. The ``.opj`` writer is not touched: its Date format byte was tried and reverted
(F-783). Pure ``io``.
"""

from __future__ import annotations

import dataclasses
import math
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.axis_dates import is_date_only
from quantized.io.origin_graph import GraphSpec
from quantized.io.table_export_time import clock_text

__all__ = ["DATE", "TIME", "column_kinds", "date_cells", "day_graph", "format_lines"]

#: LabTalk ``wks.col.format`` codes (F-571): 2 Time, 3 Date.
DATE, TIME = 3, 2
_EPOCH_DAY, _DAY = 2440587.0, 86400.0


def column_kinds(
    meta: Mapping[str, Any], labels: Sequence[str]
) -> tuple[int | None, list[int | None]]:
    """The LabTalk format of the X column and of each channel in ``labels``: ``DATE``, ``TIME`` or
    None (a number), from the importers' flags."""
    x = (
        DATE
        if meta.get("time_is_datetime") is True
        else TIME
        if meta.get("time_is_clock") is True
        else None
    )
    named = meta.get("time_columns")
    named = named if isinstance(named, Mapping) else {}
    code = {"datetime": DATE, "clock": TIME}
    entries = [named.get(label) for label in labels]
    return x, [code.get(e) if isinstance(e, str) else None for e in entries]


def _iso(secs: float, date_only: bool) -> str:
    if not math.isfinite(secs):
        return ""
    try:
        stamp = datetime.fromtimestamp(secs, tz=UTC)
    except (OverflowError, OSError, ValueError):
        return ""
    text = stamp.strftime("%Y-%m-%d") if date_only else stamp.strftime("%Y-%m-%d %H:%M:%S")
    if not stamp.microsecond or date_only:
        return text
    return f"{text}.{stamp.microsecond:06d}".rstrip("0")  # to the microsecond


def date_cells(col: NDArray[np.float64], kind: int) -> list[str]:
    """The CSV cells of a date (``DATE``) or clock (``TIME``) column; a missing value is blank."""
    if kind == TIME:
        return [clock_text(float(v)) for v in col]
    date_only = is_date_only(col)
    return [_iso(float(v), date_only) for v in col]


def format_lines(column: int, kind: int) -> list[str]:
    """The script lines that make worksheet column ``column`` (1-based) a Date or Time column."""
    name = "Date" if kind == DATE else "Time"
    return [f"wks.col{column}.format = {kind};  // {name}"]


def _day(v: float | None, kind: int | None) -> float | None:
    if v is None or kind is None or not math.isfinite(v):
        return v
    return v / _DAY + _EPOCH_DAY if kind == DATE else v / _DAY


def day_graph(
    graph: GraphSpec, x_kind: int | None, y_kinds: Sequence[int | None], x_data: NDArray[np.float64]
) -> tuple[GraphSpec, NDArray[np.float64]]:
    """``graph`` with its typed limits on a date or clock axis in Origin's day numbers (as the data
    is there), and ``x_data`` likewise; ``y_kinds`` is the kind of each of ``graph.y_keys`` (all
    one, or the primary axis is a number axis). A number axis is unchanged."""
    y = y_kinds[0] if y_kinds and all(k == y_kinds[0] for k in y_kinds) else None
    x_lim = graph.x_lim and (_day(graph.x_lim[0], x_kind), _day(graph.x_lim[1], x_kind))
    y_lim = graph.y_lim and (_day(graph.y_lim[0], y), _day(graph.y_lim[1], y))
    days = (
        x_data
        if x_kind is None
        else np.array([_day(float(v), x_kind) for v in x_data], dtype=float)
    )
    return dataclasses.replace(graph, x_lim=x_lim, y_lim=y_lim), days
