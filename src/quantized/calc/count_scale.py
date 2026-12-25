"""Counts behind a Y column, for the √Y (counting statistics) error column.

The Python twin of ``frontend/src/lib/countScale.ts`` and
``store/computedErrorRun.ts`` ``errorExpr``: a replayed √Y step has to use the
counting time of the file it runs on, never the one it was recorded on.
"""

from __future__ import annotations

import math
import re

import numpy as np

from ..datastruct import DataStruct
from .column_formula import channel_index

__all__ = ["count_scale", "sqrt_error_formula"]

_TIME_KEYS = ("counting_time", "time_per_step", "step_time", "count_time", "dwell_time")
_COUNTS_UNIT = re.compile(r"(counts?|cts?|events?)", re.IGNORECASE)
_RATE_UNIT = re.compile(
    r"(cps|c/s|cts?/s|counts?/s|counts?\s*per\s*second|1/s|s\^?-1|hz)", re.IGNORECASE
)


def count_scale(data: DataStruct, channel: int) -> float | None:
    """Counts per unit of channel ``channel``, or None when the file does not say."""
    unit = (data.units[channel] or "").strip()
    if _COUNTS_UNIT.fullmatch(unit):
        y = np.asarray(data.values[:, channel], dtype=float)
        y = y[np.isfinite(y)]
        return 1.0 if bool(np.all(np.abs(y - np.floor(y + 0.5)) < 1e-9)) else None
    if _RATE_UNIT.fullmatch(unit):
        for key in _TIME_KEYS:
            t = data.metadata.get(key)
            if isinstance(t, int | float | np.number) and not isinstance(t, bool):
                if math.isfinite(float(t)) and float(t) > 0:
                    return float(t)
    return None


def sqrt_error_formula(data: DataStruct, letter: str) -> str | None:
    """The √Y error formula over column ``letter`` of ``data``: sqrt(max(Y t, 1)) / t
    with this file's counting time ``t`` (sqrt(max(Y, 1)) for raw or unknown
    counts). None when ``data`` has no such column."""
    i = channel_index(letter)
    if i is None or i >= len(data.labels):
        return None
    t = count_scale(data, i)
    if t is None or t == 1.0:
        return f"sqrt(max({letter}, 1))"
    return f"sqrt(max({letter} * {t!r}, 1)) / {t!r}"
