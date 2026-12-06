"""Date and time-of-day columns in the Origin ``.ogs`` export and its paired CSV.

A date column holds UTC epoch seconds; the CSV writes it as Origin's day number and the script sets
the column's Format (``wks.colN.format = 4``, a clock ``3``: LabTalk's list is the record nibble
plus one), so Origin reads dates, not 1772368000. Verified in Origin 2026b by COM (ledger F-810):
ISO text stays text and both of the earlier format codes were wrong. A number column and a file
with no date column are written exactly as before. Synthetic data only.
"""

from __future__ import annotations

from datetime import UTC, datetime

import numpy as np

from quantized.datastruct import DataStruct
from quantized.io.origin import GraphSpec, format_origin_script

_T0 = datetime(2026, 3, 1, 12, 0, tzinfo=UTC).timestamp()
_DAY_NUMBER = 2440587.0 + _T0 / 86400.0  # Origin's day number of _T0 (F-782)


def _ds(meta: dict[str, object], *, midnight: bool = False) -> DataStruct:
    stamps = [_T0 - 12 * 3600 + 86400.0 * i if midnight else _T0 + 3600.0 * i for i in range(4)]
    return DataStruct(
        time=np.array(stamps),
        values=np.array([[20.0 + i, 3600.0 * (9 + i)] for i in range(4)]),
        labels=["Temp", "At"],
        units=["C", ""],
        metadata=meta,
    )


def _lines(csv_text: str) -> list[str]:
    return csv_text.splitlines()


def test_a_date_x_is_a_day_number_and_gets_its_format() -> None:
    csv_text, ogs = format_origin_script(_ds({"time_is_datetime": True}), created="t")
    assert _lines(csv_text)[2] == f"{_DAY_NUMBER!r},20,32400"
    assert "wks.col1.format = 4;  // Date" in ogs
    assert "wks.col1.subformat = 11;" in ogs  # a time of day: show it
    assert "format" not in ogs.split("wks.col2.type")[1].split("wks.col3")[0]  # Temp stays a number


def test_an_all_midnight_column_is_written_as_plain_dates() -> None:
    csv_text, _ = format_origin_script(_ds({"time_is_datetime": True}, midnight=True), created="t")
    cells = [float(row.split(",")[0]) for row in _lines(csv_text)[2:]]
    assert cells == [_DAY_NUMBER - 0.5 + i for i in range(4)]  # whole days: midnight
    assert "subformat" not in _format_text(_ds({"time_is_datetime": True}, midnight=True))


def test_a_flagged_channel_gets_the_date_or_time_format() -> None:
    meta = {"time_columns": {"Temp": "datetime", "At": "clock"}}
    csv_text, ogs = format_origin_script(_ds(meta), created="t")
    assert _lines(csv_text)[2].split(",")[1:] == [repr(2440587.0 + 20.0 / 86400.0), "09:00:00"]
    assert "wks.col2.format = 4;  // Date" in ogs
    assert "wks.col3.format = 3;  // Time" in ogs
    assert "wks.col1.format" not in ogs


def test_a_dataset_with_no_date_column_is_written_as_before() -> None:
    csv_text, ogs = format_origin_script(_ds({}), created="t")
    assert _lines(csv_text)[2] == f"{_T0:.10g},20,32400"
    assert ".format" not in ogs


def test_a_missing_date_is_a_blank_cell() -> None:
    ds = _ds({"time_columns": {"Temp": "datetime"}})
    values = np.array(ds.values)
    values[1, 0] = np.nan
    csv_text, _ = format_origin_script(
        DataStruct(
            time=ds.time, values=values, labels=ds.labels, units=ds.units, metadata=ds.metadata
        ),
        created="t",
    )
    assert _lines(csv_text)[3].split(",")[1] == ""


def test_the_csv_day_numbers_are_the_epoch_seconds_back() -> None:
    ds = _ds({"time_is_datetime": True})
    csv_text, _ = format_origin_script(ds, created="t")
    days = np.array([float(r.split(",")[0]) for r in _lines(csv_text)[2:]])
    assert np.allclose((days - 2440587.0) * 86400.0, ds.time, atol=1e-4, rtol=0)


def _format_text(ds: DataStruct) -> str:
    return format_origin_script(ds, created="t")[1]


def test_a_date_axis_limit_is_an_origin_day_number() -> None:
    ds = _ds({"time_is_datetime": True})
    graph = GraphSpec(y_keys=(0,), x_lim=(_T0, _T0 + 7200.0), y_lim=(10.0, 30.0))
    _, ogs = format_origin_script(ds, created="t", graph=graph)
    assert f"layer.x.from = {_DAY_NUMBER:.10g};" in ogs
    assert f"layer.x.to = {_DAY_NUMBER + 7200.0 / 86400.0:.10g};" in ogs
    assert "layer.y.from = 10;" in ogs  # Temp is a number axis: unchanged


def test_a_date_y_limit_is_an_origin_day_number() -> None:
    ds = _ds({"time_columns": {"Temp": "datetime"}})
    graph = GraphSpec(y_keys=(0,), y_lim=(_T0, _T0 + 3600.0))
    _, ogs = format_origin_script(ds, created="t", graph=graph)
    assert f"layer.y.from = {_DAY_NUMBER:.10g};" in ogs
