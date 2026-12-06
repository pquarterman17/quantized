"""Date and time columns in an ``.opj`` export (F-783).

A date column of the app holds epoch seconds (UTC), a clock column seconds since midnight
(``metadata.time_is_datetime`` / ``time_is_clock`` for the X, ``metadata.time_columns`` by label
for a value column; ``io/origin_dates.py``). Origin stores a Date as a day number (1970-01-01
00:00 is 2440587.0) and a Time as a fraction of a day, so the writer converts them back: the
numbers Origin expects, exactly what ``origin_dates`` reads (the round trip is tested).

The column's FORMAT is written as Origin writes it (``writer_blocks.prop_block``, ledger F-788):
offset 30 the format (3 Date, 2 Time), offset 31 the display pattern, and the two Text & Numeric
bits next to them cleared. The nibble alone left them set and the cells read ``--`` (F-783's
reverted attempt); Origin 2026b opens the file with the columns as dates (``date_format_oracle``
read-back, F-788). ``dated_columns`` names the columns so the export route can say it.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct

__all__ = ["column_formats", "dated_columns", "origin_numbers"]

_EPOCH_DAY = 2440587.0
_DATE, _TIME = 3, 2  # the column Format of the property block (low nibble of offset 30, F-571)
# Origin's display pattern - 1 (F-788): date "M/d/yyyy" (sub 1), "M/d/yyyy HH:mm:ss" (sub 11);
# time "HH:mm:ss" (sub 3)
_DATE_PLAIN, _DATE_STAMP, _TIME_SECONDS = 0, 10, 2


def _kinds(ds: DataStruct) -> list[str | None]:
    """The kind of the X column, then of every value column: ``"datetime"``, ``"clock"`` or None."""
    meta = ds.metadata
    x = (
        "datetime"
        if meta.get("time_is_datetime") is True
        else ("clock" if meta.get("time_is_clock") is True else None)
    )
    named = meta.get("time_columns")
    named = named if isinstance(named, dict) else {}
    return [
        x,
        *(
            named.get(label) if named.get(label) in ("datetime", "clock") else None
            for label in ds.labels
        ),
    ]


def origin_numbers(ds: DataStruct) -> list[NDArray[np.float64]]:
    """The X column, then every value column, as Origin stores them."""
    arrays = [np.asarray(ds.time, dtype=float)] + [
        np.asarray(ds.values[:, j], dtype=float) for j in range(ds.values.shape[1])
    ]
    out = []
    for kind, a in zip(_kinds(ds), arrays, strict=False):
        out.append(
            a / 86400.0 + _EPOCH_DAY
            if kind == "datetime"
            else a / 86400.0
            if kind == "clock"
            else a
        )
    return out


def column_formats(ds: DataStruct) -> list[tuple[int, int] | None]:
    """``(format, pattern byte)`` of the X column, then of every value column: a Date shows the
    time of day only where a value has one, a clock shows seconds; None for a number."""
    out: list[tuple[int, int] | None] = []
    for kind, a in zip(_kinds(ds), origin_numbers(ds), strict=False):
        if kind == "clock":
            out.append((_TIME, _TIME_SECONDS))
        elif kind == "datetime":
            ok = a[np.isfinite(a)]
            whole = bool(ok.size) and bool(np.all(np.abs(ok - np.round(ok)) < 1e-9))
            out.append((_DATE, _DATE_PLAIN if whole else _DATE_STAMP))
        else:
            out.append(None)
    return out


def dated_columns(ds: DataStruct) -> list[str]:
    """Long names of the columns written as day numbers (the X column is named ``X``)."""
    kinds = _kinds(ds)
    names = ["X", *map(str, ds.labels)]
    return [n for k, n in zip(kinds, names, strict=False) if k is not None]
