"""The date-aware default X tick format (worksheet audit #7).

A CSV or spreadsheet whose first column holds dates imports with that column
as epoch seconds and ``metadata["time_is_datetime"]``. Origin shows such a
column, and a plot against it, as dates; we drew ``1,772,368,000``. With the
X format left on ``auto`` a timestamp X axis now reads as date + time, on
screen (``frontend/src/lib/axisFormat.ts``'s ``dateAwareXFmt``) and in every
export (the figure routes), by the one rule below. Pure: no matplotlib, so the
route layer can resolve it before the heavy renderer loads.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

import numpy as np

__all__ = ["date_aware_x_fmt", "is_date_only", "x_is_datetime", "x_time_kind"]


def x_is_datetime(metadata: Mapping[str, Any], x_key: object) -> bool:
    """Whether the plotted X is a timestamp column: the dataset's own axis
    (``x_key`` None) recognised as dates on import."""
    return x_key is None and metadata.get("time_is_datetime") is True



def x_time_kind(
    metadata: Mapping[str, Any],
    x_key: object,
    labels: Sequence[str] = (),
    x_time: Mapping[str, Any] | None = None,
) -> str | None:
    """What the plotted X holds: ``"date"`` (epoch seconds), ``"time"`` (seconds since
    midnight) or ``None``. The request's own ``x_time`` (the kind and pattern the screen
    reads from the worksheet's column format, which the server never sees) wins; without
    it the importers' flags decide: ``time_is_datetime`` / ``time_is_clock`` for the sheet's
    own X, ``time_columns`` (by column label) for a value column picked as X."""
    if x_time is not None:
        kind = x_time.get("kind")
        return kind if kind in ("date", "time") else None
    if x_key is None:
        if metadata.get("time_is_datetime") is True:
            return "date"
        return "time" if metadata.get("time_is_clock") is True else None
    label = x_key if isinstance(x_key, str) else None
    if isinstance(x_key, int) and not isinstance(x_key, bool) and 0 <= x_key < len(labels):
        label = labels[x_key]
    named = metadata.get("time_columns")
    entry = named.get(label) if isinstance(named, Mapping) and label is not None else None
    return {"clock": "time", "datetime": "date"}.get(entry) if isinstance(entry, str) else None


def is_date_only(time: Iterable[float]) -> bool:
    """Is every finite timestamp (epoch seconds, UTC) at midnight? Such a column
    reads as plain dates (the rule the CSV export uses; the screen's
    ``lib/dateOnly.ts`` is the same). The column does not record whether it came
    from date-only text, so one value with a time of day makes it a date + time."""
    t = np.asarray(time, dtype=float)
    t = t[np.isfinite(t)]
    return bool(t.size) and bool(np.all(t % 86400.0 == 0.0))


def date_aware_x_fmt(
    fmt: Mapping[str, Any] | None,
    is_datetime: bool,
    is_clock: bool = False,
    date_only: bool = False,
) -> Mapping[str, Any] | None:
    """The X format to draw with: ``auto`` (``None`` or mode ``"auto"``) on a
    timestamp X becomes ``"datetime"``, on a time-of-day X (seconds since
    midnight, ``metadata["time_is_clock"]``) ``"clock"`` (`clock_ticks`); a
    timestamp X that is all midnight (``date_only``) ``"date"``, so its ticks
    carry no ``00:00``. Anything explicit is kept."""
    if not (is_datetime or is_clock) or (fmt is not None and fmt.get("mode", "auto") != "auto"):
        return fmt
    mode = ("date" if date_only else "datetime") if is_datetime else "clock"
    return {**(fmt or {"digits": 2}), "mode": mode}
