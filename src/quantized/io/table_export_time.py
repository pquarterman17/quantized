"""Date and time-of-day columns of a worksheet export: the closed pattern lists and their files.

The frontend (``lib/columnTime.ts``) sends a ``datetime`` column as epoch seconds (UTC) and a
``time`` column as seconds since midnight, with the column's ``pattern`` from a CLOSED list.
CSV and TSV keep a date as ISO text (it re-imports, and it loses nothing) and write a time of
day as ``HH:MM:SS`` (milliseconds when present, wrapping every 24 hours like the grid). Excel
gets real cells: a date cell, and a time as a fraction of a day, each with the number format
of its pattern, so the cell shows what the worksheet showed and still is a date.

Pure ``io`` layer.
"""

from __future__ import annotations

import math

__all__ = ["XLSX_DATE_FORMATS", "XLSX_TIME_FORMATS", "check_pattern", "clock_text", "excel_format"]

#: Date pattern -> Excel number format (lib/columnTime.ts DATE_PATTERNS: the same nine).
XLSX_DATE_FORMATS: dict[str, str] = {
    "YYYY-MM-DD": "yyyy-mm-dd",
    "YYYY-MM-DD HH:MM": "yyyy-mm-dd hh:mm",
    "YYYY-MM-DD HH:MM:SS": "yyyy-mm-dd hh:mm:ss",
    "DD.MM.YYYY": "dd.mm.yyyy",
    "DD/MM/YYYY": "dd/mm/yyyy",
    "MM/DD/YYYY": "mm/dd/yyyy",
    "D MMM YYYY": "d mmm yyyy",
    "MMM YYYY": "mmm yyyy",
    "YYYY": "yyyy",
}
#: Time pattern -> Excel number format (TIME_PATTERNS).
XLSX_TIME_FORMATS: dict[str, str] = {
    "HH:MM": "hh:mm",
    "HH:MM:SS": "hh:mm:ss",
    "HH:MM:SS.sss": "hh:mm:ss.000",
    "h:MM AM/PM": "h:mm AM/PM",
}


def check_pattern(kind: str, pattern: str) -> None:
    """Refuse a pattern outside the closed list of ``kind`` (empty = the default look)."""
    allowed = (
        XLSX_DATE_FORMATS if kind == "datetime" else XLSX_TIME_FORMATS if kind == "time" else {}
    )
    if pattern and pattern not in allowed:
        raise ValueError(f"unknown {kind} pattern {pattern!r}")


def excel_format(kind: str, pattern: str) -> str:
    """The Excel number format of a ``datetime`` / ``time`` column (default look: no pattern)."""
    if kind == "time":
        return XLSX_TIME_FORMATS.get(pattern, "hh:mm:ss")
    return XLSX_DATE_FORMATS.get(pattern, "yyyy-mm-dd hh:mm:ss")


def clock_text(value: float | None) -> str:
    """Seconds since midnight as ``HH:MM:SS`` (``.fff`` with milliseconds), wrapping every 24 h."""
    if value is None or not math.isfinite(value):
        return ""
    total_ms = round(value * 1000) % 86_400_000
    seconds, ms = divmod(total_ms, 1000)
    hh, rest = divmod(seconds, 3600)
    mm, ss = divmod(rest, 60)
    text = f"{hh:02d}:{mm:02d}:{ss:02d}"
    return f"{text}.{ms:03d}" if ms else text
