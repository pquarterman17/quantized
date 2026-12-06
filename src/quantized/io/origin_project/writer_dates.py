"""Date and time columns in an ``.opj`` export (F-783).

A date column of the app holds epoch seconds (UTC), a clock column seconds since midnight
(``metadata.time_is_datetime`` / ``time_is_clock`` for the X, ``metadata.time_columns`` by label
for a value column; ``io/origin_dates.py``). Origin stores a Date as a day number (1970-01-01
00:00 is 2440587.0) and a Time as a fraction of a day, so the writer converts them back: the
numbers Origin expects, exactly what ``origin_dates`` reads (the round trip is tested).

The column's Date / Time FORMAT is written too: the low nibble of property block offset 30
(``origin_format_codes``: 3 for a date, 2 for a time of day, F-571), so Origin opens the column
as dates, not day numbers. Only that nibble is touched: the association bytes that unbind the
data when wrong (``writer_blocks.prop_block``) stay as they were. No Origin session can open a
file here, so the file is verified by our own reader (the round trip is tested), not by Origin.
The display PATTERN is not written (no byte is proven to name it). ``dated_columns`` names the
columns so the export route can say it.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.datastruct import DataStruct

__all__ = ["dated_columns", "origin_format_codes", "origin_numbers"]

_EPOCH_DAY = 2440587.0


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


def origin_format_codes(ds: DataStruct) -> list[int]:
    """The format nibble of the X column, then of every value column: 3 date, 2 time, 9 else."""
    return [{"datetime": 3, "clock": 2}.get(k or "", 9) for k in _kinds(ds)]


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


def dated_columns(ds: DataStruct) -> list[str]:
    """Long names of the columns written as day numbers (the X column is named ``X``)."""
    kinds = _kinds(ds)
    names = ["X", *map(str, ds.labels)]
    return [n for k, n in zip(kinds, names, strict=False) if k is not None]
