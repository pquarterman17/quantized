"""Date and time-of-day columns in the Origin ``.ogs`` export (``io/origin.py``).

A date column (``metadata.time_is_datetime``, ``time_columns``) holds UTC epoch seconds; a clock
column holds seconds since midnight (``calc.axis_dates``). The paired CSV used to write those
numbers as they are, so Origin read ``1772368000`` and drew a number line. Now:

* the CSV writes a date as Origin's own day number (Julian day, ``repr`` of the double) and a
  clock as ``HH:MM:SS`` (impASC reads that as a Time column by itself);
* the script sets the column's Format after the import, ``wks.colN.format = 4`` (Date) or ``3``
  (Time) - LabTalk's list is the record's nibble plus one (F-810; this module used 3 and 2) - and
  ``wks.colN.subformat = 11`` (``M/d/yyyy HH:mm:ss``) where a date has a time of day;
* the graph's typed limits on a date axis are written as Origin day numbers (Julian day,
  1970-01-01 is 2440587.0, F-782; a clock as a fraction of a day), as the data is a date there now.

VERIFIED in Origin 2026b (F-810, COM, 2026-12-06): ``impASC`` leaves ISO date text as TEXT, and
``wks.colN.format = 3`` on it made the column a Time column of garbage (2027.25), ``= 4`` made it
``--``; a CSV of day numbers with ``format = 4`` opens as dates (3/1/2026), a ``HH:MM:SS`` CSV
column is a Time column already and ``format = 3`` keeps it. Pure ``io``.
"""

from __future__ import annotations

import dataclasses
import math
from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.axis_dates import is_date_only
from quantized.io.origin_graph import GraphSpec
from quantized.io.table_export_time import clock_text

__all__ = [
    "DATE",
    "TIME",
    "column_kinds",
    "date_cells",
    "day_graph",
    "format_lines",
    "has_time_of_day",
]

#: LabTalk ``wks.col.format`` codes: 3 Time, 4 Date (the record nibble of F-571 plus one, F-810).
DATE, TIME = 4, 3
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


def date_cells(col: NDArray[np.float64], kind: int) -> list[str]:
    """The CSV cells of a date (``DATE``) or clock (``TIME``) column; a missing value is blank."""
    if kind == TIME:
        return [clock_text(float(v)) for v in col]
    return [_day_text(float(v)) for v in col]


def _day_text(secs: float) -> str:
    """A date as Origin's day number, to the microsecond; blank for a missing or absurd value."""
    if not math.isfinite(secs) or abs(secs) > 1e14:
        return ""
    return repr(secs / _DAY + _EPOCH_DAY)


def has_time_of_day(col: NDArray[np.float64]) -> bool:
    """Does any value of a date column carry a time of day?"""
    return not is_date_only(col)


def format_lines(column: int, kind: int, stamp: bool = False) -> list[str]:
    """The script lines that make worksheet column ``column`` (1-based) a Date or Time column;
    ``stamp``: a date shows its time of day too."""
    name = "Date" if kind == DATE else "Time"
    out = [f"wks.col{column}.format = {kind};  // {name}"]
    if kind == DATE and stamp:
        out.append(f"wks.col{column}.subformat = 11;  // M/d/yyyy HH:mm:ss")
    return out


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
