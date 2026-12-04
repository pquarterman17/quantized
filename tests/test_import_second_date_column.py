"""A second date column of a direct CSV or Excel import is a date column, not text.

``Date,Stamp,Reading``: the first date column is the X axis (``time_is_datetime``); the second
used to
stay a text label. It now reads by the same strict rule as the X column, into UTC epoch seconds,
and is
recorded in ``metadata["time_columns"]`` (the key the frontend column reader reads, as for a
clock column).
Synthetic files only.
"""

from __future__ import annotations

from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pytest

from quantized.io.delimited import import_csv

T = datetime(2026, 3, 24, 0, 0, tzinfo=UTC).timestamp()


def _csv(tmp_path: Path, text: str) -> Path:
    p = tmp_path / "d.csv"
    p.write_text(text, encoding="utf-8")
    return p


def test_a_second_date_column_becomes_a_date_channel(tmp_path: Path) -> None:
    ds = import_csv(
        _csv(tmp_path, "Date,Stamp,Reading\n2026-03-24,2026-03-25,1.5\n2026-03-25,2026-03-26,2.5\n")
    )
    assert ds.metadata["time_is_datetime"] is True
    assert list(ds.labels) == ["Stamp", "Reading"]
    assert ds.metadata["time_columns"] == {"Stamp": "datetime"}
    np.testing.assert_allclose(ds.values[:, 0], [T + 86400, T + 2 * 86400])
    assert "text_columns" not in ds.metadata
    assert any("Stamp" in n and "read as dates" in n for n in ds.metadata["notes"])


def test_dotted_dates_and_blanks_read_and_a_text_column_stays_text(tmp_path: Path) -> None:
    ds = import_csv(
        _csv(
            tmp_path,
            "Date,Stamp,Note,Reading\n2026-03-24,25.03.2026,a,1\n"
            "2026-03-25,,b,2\n2026-03-26,27.03.2026,c,3\n",
        )
    )
    assert ds.metadata["time_columns"] == {"Stamp": "datetime"}
    assert np.isnan(ds.values[1, 0]) and ds.values[2, 0] == T + 3 * 86400
    assert "Note" in ds.metadata["text_columns"]


def test_a_number_column_and_a_mostly_text_column_are_untouched(tmp_path: Path) -> None:
    ds = import_csv(
        _csv(tmp_path, "Date,Code,Reading\n2026-03-24,A1,1\n2026-03-25,B2,2\n2026-03-26,C3,3\n")
    )
    assert "time_columns" not in ds.metadata
    assert ds.metadata["text_columns"]["Code"] == ["A1", "B2", "C3"]


def test_a_two_digit_year_or_prose_is_not_a_date(tmp_path: Path) -> None:
    ds = import_csv(
        _csv(tmp_path, "Date,Stamp,Reading\n2026-03-24,tomorrow,1\n2026-03-25,next week,2\n")
    )
    assert "time_columns" not in ds.metadata


def test_an_excel_second_date_column_is_a_date_channel(tmp_path: Path) -> None:
    openpyxl = pytest.importorskip("openpyxl")
    from quantized.io.excel import import_excel

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(["Date", "Stamp", "Reading"])
    for i in range(4):
        ws.append([datetime(2026, 3, 24 + i), datetime(2026, 4, 1 + i, 6, 30), 1.0 + i])
    path = tmp_path / "d.xlsx"
    wb.save(path)
    ds = import_excel(path)
    assert ds.metadata["time_is_datetime"] is True
    assert list(ds.labels) == ["Stamp", "Reading"]
    assert ds.metadata["time_columns"] == {"Stamp": "datetime"}
    assert ds.values[0, 0] == datetime(2026, 4, 1, 6, 30, tzinfo=UTC).timestamp()
    assert ds.values[3, 1] == 4.0
