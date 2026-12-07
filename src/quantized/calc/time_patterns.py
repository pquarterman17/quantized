"""A date or time of day drawn in one of the closed display patterns of a worksheet column.

The Python twin of ``frontend/src/lib/columnTime.ts``'s ``formatTimeCell`` (the date and time
kinds), so an axis whose column has a pattern reads the same on screen and in the export. Pinned
from both sides by ``tests/fixtures/wire/time_patterns.json``.

The meaning of the number: a date is epoch seconds (UTC), a time of day seconds since midnight.
A pattern is one of the closed lists below, never a free format string. A value that cannot be
drawn in its pattern (a date past year 9999) reads as the plain number. Calendar arithmetic is
exact and in UTC (``datetime.date`` ordinals), so no time zone or daylight-saving day moves a label.
"""

from __future__ import annotations

import math
from datetime import date

__all__ = [
    "DATE_PATTERNS",
    "TIME_PATTERNS",
    "format_time_cell",
    "is_known_pattern",
    "widest_time_label",
]

DATE_PATTERNS = (
    "YYYY-MM-DD",
    "YYYY-MM-DD HH:MM",
    "YYYY-MM-DD HH:MM:SS",
    "DD.MM.YYYY",
    "DD/MM/YYYY",
    "MM/DD/YYYY",
    "D MMM YYYY",
    "MMM YYYY",
    "YYYY",
)
TIME_PATTERNS = ("HH:MM", "HH:MM:SS", "HH:MM:SS.sss", "h:MM AM/PM")
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
_MS_PER_DAY = 86_400_000
_FIRST_DAY, _END_DAY = -719_162, 2_932_897  # 0001-01-01 and 10000-01-01 as days since 1970
_EPOCH_ORDINAL = 719_163  # date.toordinal() of 1970-01-01 is 719163


def is_known_pattern(kind: str, pattern: object) -> bool:
    """Is ``pattern`` in the closed list of ``kind`` ("date" or "time")?"""
    lst = DATE_PATTERNS if kind == "date" else TIME_PATTERNS if kind == "time" else ()
    return isinstance(pattern, str) and pattern in lst


def _js_number(v: float) -> str:
    return str(int(v)) if v == int(v) and abs(v) < 1e21 else repr(v)


def _whole_ms(v: float, with_ms: bool) -> int:
    ms = math.floor(v * 1000 + 0.5)  # Math.round: a half rounds up
    return ms if with_ms else (ms // 1000) * 1000


def _p2(n: int) -> str:
    return f"{n:02d}"


def _date(v: float, pattern: str) -> str:
    if not math.isfinite(v) or abs(v) > 1e12:
        return _js_number(v) if math.isfinite(v) else "—"
    total = _whole_ms(v, False)
    days = total // _MS_PER_DAY
    if days < _FIRST_DAY or days >= _END_DAY:
        return _js_number(v)
    sod = total - days * _MS_PER_DAY
    d = date.fromordinal(days + _EPOCH_ORDINAL)
    hh, mi = sod // 3_600_000, (sod % 3_600_000) // 60_000
    ss = (sod % 60_000) // 1000
    year = f"{d.year:04d}"
    hm = f"{_p2(hh)}:{_p2(mi)}"
    if pattern == "YYYY-MM-DD":
        return f"{year}-{_p2(d.month)}-{_p2(d.day)}"
    if pattern == "YYYY-MM-DD HH:MM":
        return f"{year}-{_p2(d.month)}-{_p2(d.day)} {hm}"
    if pattern == "DD.MM.YYYY":
        return f"{_p2(d.day)}.{_p2(d.month)}.{year}"
    if pattern == "DD/MM/YYYY":
        return f"{_p2(d.day)}/{_p2(d.month)}/{year}"
    if pattern == "MM/DD/YYYY":
        return f"{_p2(d.month)}/{_p2(d.day)}/{year}"
    if pattern == "D MMM YYYY":
        return f"{d.day} {_MONTHS[d.month - 1]} {year}"
    if pattern == "MMM YYYY":
        return f"{_MONTHS[d.month - 1]} {year}"
    if pattern == "YYYY":
        return year
    f_ms = _whole_ms(v, True)  # the fraction of a second only when there is one
    ms = (f_ms - (f_ms // _MS_PER_DAY) * _MS_PER_DAY) % 1000
    tail = f".{ms:03d}" if ms else ""
    return f"{year}-{_p2(d.month)}-{_p2(d.day)} {hm}:{_p2(ss)}{tail}"


def _clock(v: float, pattern: str) -> str:
    total = _whole_ms(v, pattern == "HH:MM:SS.sss")
    sod = total % _MS_PER_DAY  # wraps every 24 h, as the clock axis does
    hh, mi, ss = sod // 3_600_000, (sod % 3_600_000) // 60_000, (sod % 60_000) // 1000
    if pattern == "HH:MM":
        return f"{_p2(hh)}:{_p2(mi)}"
    if pattern == "h:MM AM/PM":
        return f"{12 if hh % 12 == 0 else hh % 12}:{_p2(mi)} {'AM' if hh < 12 else 'PM'}"
    out = f"{_p2(hh)}:{_p2(mi)}:{_p2(ss)}"
    return f"{out}.{sod % 1000:03d}" if pattern == "HH:MM:SS.sss" else out


def widest_time_label(kind: str, pattern: str) -> int:
    """The most characters a label of ``pattern`` takes (the clock axis spaces its ticks by it)."""
    probes = (0.0, 9 * 3600 + 5 * 60 + 5.5, 12 * 3600 + 59 * 60 + 59.5, 23 * 3600 + 59 * 60 + 59.5)
    return max(len(format_time_cell(v, kind, pattern)) for v in probes)


def format_time_cell(v: float, kind: str, pattern: str) -> str:
    """``v`` as a date (``kind`` "date") or a time of day ("time") in ``pattern``; "" for a value
    that is not a number (a tick that is not drawn)."""
    if not math.isfinite(v):
        return ""
    if kind == "time":
        return _js_number(v) if abs(v) > 1e12 else _clock(v, pattern)
    return _date(v, pattern)
