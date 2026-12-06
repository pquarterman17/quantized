"""The automatic text of date ticks: the twin of ``frontend/src/lib/dateTickText.ts``.

ISO-like, its parts following the span the ticks cover. Ticks all at midnight (or a whole number
of days apart at one time of day) read as dates (a
year, a month or a day, by the coarsest they all are); otherwise a time of day, with seconds when
the ticks are closer than a minute, and the date once, on the first tick and where the day changes,
never on every tick of one day. The ``time`` format keeps the clock alone while the ticks are closer
than a day.

Pinned to the screen by ``tests/fixtures/wire/date_tick_text.json`` (the screen's vitest writes it).
Pure: no matplotlib here.
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from datetime import UTC, datetime

__all__ = ["date_tick_texts", "iso"]

_DAY = 86_400


def iso(t: float) -> str | None:
    """``YYYY-MM-DDTHH:MM:SS`` of an epoch second in UTC, None when it is no date."""
    if not math.isfinite(t):
        return None
    try:
        return datetime.fromtimestamp(math.floor(t), tz=UTC).strftime("%Y-%m-%dT%H:%M:%S")
    except (OSError, OverflowError, ValueError):
        return None


def date_tick_texts(ticks: Sequence[float], mode: str) -> list[str | None]:
    """The label of each of ``ticks`` (any order; None for a value that is no date)."""
    at = [iso(x) for x in ticks]
    t = sorted(x for x, s in zip(ticks, at, strict=True) if s)
    step = 0.0
    for a, b in zip(t, t[1:], strict=False):
        if b > a and (not step or b - a < step):
            step = b - a
    # whole days apart at one time of day (anchored at a noon axis start): the date says it all
    days = bool(t) and step >= _DAY and step % _DAY == 0 and all(x % _DAY == t[0] % _DAY for x in t)
    whole = (
        (all(x % _DAY == 0 for x in t) and (mode != "time" or step >= _DAY))
        or (mode == "date" and not step)
        or (days and mode != "time")
    )
    stamps = [iso(x) or "" for x in t]
    part = 10
    if step and all(s[5:10] == "01-01" for s in stamps):
        part = 4
    elif step and all(s[8:10] == "01" for s in stamps):
        part = 7
    secs = (step < 60 or any(x % 60 for x in t)) if step else mode == "time"
    out: list[str | None] = []
    for x, s in zip(ticks, at, strict=True):
        if not s:
            out.append(None)
        elif whole:
            out.append(s[:part])
        else:
            k = t.index(x)
            before = iso(t[k - 1]) if k else None
            new_day = before is None or before[:10] != s[:10]
            out.append(
                (f"{s[:10]} " if mode != "time" and new_day else "") + s[11 : 19 if secs else 16]
            )
    return out
