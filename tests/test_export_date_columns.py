"""Date and time-of-day columns in the worksheet export, through the real route and a real .xlsx.

A ``datetime`` column becomes real Excel date cells with the number format of its pattern; a
``time`` column real time cells (a fraction of a day); CSV keeps ISO text and ``HH:MM:SS``; a
pattern outside the closed list is refused.
"""

from __future__ import annotations

import io
from datetime import UTC, datetime, time

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

openpyxl = pytest.importorskip("openpyxl")

client = TestClient(app)
T0 = datetime(2026, 3, 24, 15, 4, 5, tzinfo=UTC).timestamp()


def _body(fmt: str, **over: object) -> dict[str, object]:
    cols = [
        {
            "name": "Day",
            "kind": "datetime",
            "pattern": "DD.MM.YYYY",
            "cells": [T0, T0 + 86400, None],
        },
        {"name": "At", "kind": "time", "pattern": "h:MM AM/PM", "cells": [54245.5, 3600, None]},
        {"name": "Month", "kind": "text", "cells": ["Mar", "Apr", ""]},
        {"name": "N", "kind": "number", "cells": [1, 2, 3]},
    ]
    return {"sheets": [{"name": "s", "columns": cols}], "fmt": fmt, **over}


def test_xlsx_cells_are_dates_and_times_with_their_pattern() -> None:
    resp = client.post("/api/export/worksheet", json=_body("xlsx"))
    assert resp.status_code == 200
    ws = openpyxl.load_workbook(io.BytesIO(resp.content)).active
    day, at = ws["A2"], ws["B2"]  # row 1 is the Long Name row (no unit row)
    assert isinstance(day.value, datetime)
    assert day.value == datetime(2026, 3, 24, 15, 4, 5)
    assert day.number_format == "dd.mm.yyyy"
    assert at.number_format == "h:mm AM/PM"
    assert isinstance(at.value, time)  # a real time cell: read back as a time of day
    assert (at.value.hour, at.value.minute, at.value.second) == (15, 4, 5)
    assert ws["A4"].value is None and ws["B4"].value is None
    assert ws["C2"].value == "Mar" and ws["D2"].value == 1


def test_csv_keeps_iso_text_and_a_clock() -> None:
    resp = client.post("/api/export/worksheet", json=_body("csv"))
    lines = resp.content.decode("utf-8-sig").splitlines()
    assert lines[0] == "Day,At,Month,N"
    assert lines[1] == "2026-03-24 15:04:05,15:04:05.500,Mar,1"
    assert lines[2].startswith("2026-03-25 15:04:05,01:00:00,Apr")


def test_a_default_look_without_a_pattern_is_what_it_was() -> None:
    body = _body("xlsx")
    body["sheets"][0]["columns"][0].pop("pattern")  # type: ignore[index]
    body["sheets"][0]["columns"][1].pop("pattern")  # type: ignore[index]
    content = client.post("/api/export/worksheet", json=body).content
    ws = openpyxl.load_workbook(io.BytesIO(content)).active
    assert ws["A2"].number_format == "yyyy-mm-dd hh:mm:ss"
    assert ws["B2"].number_format == "hh:mm:ss"


def test_a_pattern_outside_the_closed_list_is_refused() -> None:
    body = _body("xlsx")
    body["sheets"][0]["columns"][0]["pattern"] = "d-m-y"  # type: ignore[index]
    resp = client.post("/api/export/worksheet", json=body)
    assert resp.status_code == 422
    assert "pattern" in resp.text
