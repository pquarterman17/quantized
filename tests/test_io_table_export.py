"""Worksheet export to CSV / TSV / Excel, and back (worksheet audit #8).

The export writes a Long Name row, a Units row and the data, every column in
place -- text columns included -- and our own importers read it back with
the same names, units and text. Synthetic data only.
"""

from __future__ import annotations

import io
from datetime import UTC, datetime
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.delimited import import_csv
from quantized.io.table_export import (
    ExportColumn,
    ExportNote,
    ExportSheet,
    format_delimited,
    format_xlsx,
)

openpyxl = pytest.importorskip("openpyxl")

from quantized.io.excel import import_excel  # noqa: E402

client = TestClient(app)
T0 = datetime(2026, 3, 1, 12, 0, tzinfo=UTC).timestamp()
N = 6


def _sheet(name: str = "run 1") -> ExportSheet:
    return ExportSheet(
        name,
        [
            ExportColumn("Temperature", "K", "number", [10.0 + 5 * i for i in range(N)]),
            ExportColumn("Sample", "", "text", [f"S{i % 3}" for i in range(N)]),
            ExportColumn(
                "Resistance", "Ohm", "number", [100.5 - i if i != 2 else None for i in range(N)]
            ),
            ExportColumn("Logged", "", "datetime", [T0 + 60.0 * i for i in range(N)]),
        ],
    )


def test_csv_layout() -> None:
    text = format_delimited(_sheet())
    lines = text.splitlines()
    assert lines[0] == "Temperature,Sample,Resistance,Logged"
    assert lines[1] == "K,,Ohm,"
    assert lines[2] == "10,S0,100.5,2026-03-01 12:00:00"
    assert lines[4] == "20,S2,,2026-03-01 12:02:00"  # a blank stays blank


@pytest.mark.parametrize("delim", [",", "\t"])
def test_csv_and_tsv_round_trip(tmp_path: Path, delim: str) -> None:
    path = tmp_path / ("w.csv" if delim == "," else "w.tsv")
    path.write_text(format_delimited(_sheet(), delim), encoding="utf-8")
    ds = import_csv(path)
    assert ds.metadata["x_column_name"] == "Temperature"
    assert ds.metadata["x_column_unit"] == "K"
    assert ds.labels == ("Resistance", "Logged")  # "Logged": a date channel now
    assert ds.units[0] == "Ohm"
    np.testing.assert_allclose(ds.time, [10.0 + 5 * i for i in range(N)])
    assert np.isnan(ds.values[2, 0])
    text = ds.metadata["text_columns"]
    assert text["Sample"] == [f"S{i % 3}" for i in range(N)]
    assert ds.metadata["time_columns"] == {"Logged": "datetime"}
    assert ds.values[1, 1] == T0 + 60.0
    # the file's column order is kept
    assert ds.metadata["all_column_names"] == ["Temperature", "Sample", "Resistance", "Logged"]


def test_xlsx_round_trip_with_one_tab_per_sheet(tmp_path: Path) -> None:
    second = ExportSheet("Run:2?", [ExportColumn("Field", "Oe", "number", [0.0, 1.0, 2.0])])
    path = tmp_path / "w.xlsx"
    path.write_bytes(format_xlsx([_sheet(), second]))
    wb = openpyxl.load_workbook(path)
    assert wb.sheetnames == ["run 1", "Run_2_"]
    assert isinstance(wb["run 1"]["D3"].value, datetime)  # a real date cell
    assert wb["run 1"]["A3"].value == 10
    ds = import_excel(path)
    assert ds.metadata["x_column_name"] == "Temperature" and ds.metadata["x_column_unit"] == "K"
    assert ds.labels == ("Resistance", "Logged")  # "Logged": a date channel now
    assert ds.units[0] == "Ohm"
    assert ds.metadata["text_columns"]["Sample"][:3] == ["S0", "S1", "S2"]
    assert ds.metadata["time_columns"] == {"Logged": "datetime"}


def test_a_date_x_column_reimports_as_dates(tmp_path: Path) -> None:
    sheet = ExportSheet(
        "log",
        [
            ExportColumn("Date", "", "datetime", [T0 + 3600.0 * i for i in range(N)]),
            ExportColumn("Temp", "C", "number", [20.0 + i for i in range(N)]),
        ],
    )
    csv_path = tmp_path / "d.csv"
    csv_path.write_text(format_delimited(sheet), encoding="utf-8")
    xlsx_path = tmp_path / "d.xlsx"
    xlsx_path.write_bytes(format_xlsx([sheet]))
    for ds in (import_csv(csv_path), import_excel(xlsx_path)):
        assert ds.metadata["time_is_datetime"] is True
        np.testing.assert_allclose(ds.time, [T0 + 3600.0 * i for i in range(N)])
        assert ds.units == ("C",)


def test_text_never_becomes_a_live_formula() -> None:
    sheet = ExportSheet("s", [ExportColumn("=HYPERLINK(1)", "", "text", ["=cmd()", "-1.5", "+x"])])
    lines = format_delimited(sheet).splitlines()
    assert lines == ["'=HYPERLINK(1)", "'=cmd()", "-1.5", "'+x"]
    wb = openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet])))
    assert wb.active["A2"].value == "'=cmd()"
    assert wb.active["A2"].data_type == "s"


def test_malformed_sheets_are_refused() -> None:
    with pytest.raises(ValueError, match="different row counts"):
        format_delimited(
            ExportSheet(
                "s", [ExportColumn("a", "", "number", [1.0]), ExportColumn("b", "", "number", [])]
            )
        )


def test_the_route(tmp_path: Path) -> None:
    body = {
        "fmt": "tsv",
        "filename": "Ångström run",
        "sheets": [
            {
                "name": "s",
                "columns": [
                    {"name": "x", "unit": "s", "cells": [1, 2, 3]},
                    {"name": "label", "kind": "text", "cells": ["a", "b", None]},
                ],
            }
        ],
    }
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200, r.text
    assert r.text.splitlines()[:3] == ["x\tlabel", "s\t", "1\ta"]
    assert ".tsv" in r.headers["content-disposition"]
    body["fmt"] = "xlsx"
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200
    assert openpyxl.load_workbook(io.BytesIO(r.content)).sheetnames == ["s"]
    body["sheets"][0]["columns"][1]["cells"] = ["a"]  # type: ignore[index]
    assert client.post("/api/export/worksheet", json=body).status_code == 422


def test_xlsx_row_limit_message_counts_the_real_header_rows() -> None:
    """The limit is Excel's 1,048,576 rows less what this sheet writes above
    the data: nothing without a header, a Long Name row (and a Units row only
    when some column has a unit), plus the preamble. It was off by two."""
    too_many: list[float | str | None] = [None] * 1_048_577
    with pytest.raises(ValueError, match=r"at most 1048576 data rows"):
        format_xlsx([ExportSheet("s", [ExportColumn("a", "", "number", too_many)])], header=False)
    with pytest.raises(ValueError, match=r"at most 1048575 data rows"):
        format_xlsx([ExportSheet("s", [ExportColumn("a", "", "number", too_many[:-1])])])
    with pytest.raises(ValueError, match=r"at most 1048574 data rows"):
        columns = [ExportColumn(n, "V", "number", too_many[:-1]) for n in ("a", "b")]
        format_xlsx([ExportSheet("s", columns)])
    # One column with a unit has a single "a (V)" header row.
    with pytest.raises(ValueError, match=r"at most 1048575 data rows"):
        format_xlsx([ExportSheet("s", [ExportColumn("a", "V", "number", too_many[:-1])])])


def test_a_string_in_a_number_column_is_refused_or_parsed() -> None:
    sheet = ExportSheet("s", [ExportColumn("x", "", "number", [1.0, "oops", 3.0])])
    with pytest.raises(ValueError, match=r"column 'x'.*row 2.*'oops'.*not a number"):
        format_delimited(sheet)
    with pytest.raises(ValueError, match="not a number"):
        format_xlsx([sheet])
    # Clearly numeric text is parsed, not blanked.
    ok = ExportSheet(
        "s",
        [
            ExportColumn("x", "", "number", ["1.5", " 2 ", "", None, 4.0]),
            ExportColumn("k", "", "number", [0.0] * 5),
        ],
    )
    assert format_delimited(ok).splitlines() == ["x,k", "1.5,0", "2,0", ",0", ",0", "4,0"]
    r = client.post(
        "/api/export/worksheet",
        json={
            "fmt": "csv",
            "sheets": [{"name": "s", "columns": [{"name": "x", "cells": [1, "bad"]}]}],
        },
    )
    assert r.status_code == 422, r.text
    assert "not a number" in r.text


# ── date-only columns (acceptance pass 5, C6) ────────────────────────────────

_D0 = datetime(2024, 3, 28, tzinfo=UTC).timestamp()


def _dates(cells: list[float | None]) -> ExportSheet:
    return ExportSheet(
        "d",
        [
            ExportColumn("Date", "", "datetime", cells),
            ExportColumn("V", "", "number", [float(i) for i in range(len(cells))]),
        ],
    )


def test_an_all_midnight_date_column_is_written_date_only() -> None:
    lines = format_delimited(_dates([_D0, _D0 + 86400.0, None, _D0 + 3 * 86400.0])).splitlines()
    assert [ln.split(",")[0] for ln in lines[1:]] == [
        "2024-03-28", "2024-03-29", "", "2024-03-31",
    ]


def test_one_time_of_day_keeps_the_full_timestamp_for_the_whole_column() -> None:
    lines = format_delimited(_dates([_D0, _D0 + 86400.0 + 3600.0])).splitlines()
    assert [ln.split(",")[0] for ln in lines[1:]] == ["2024-03-28 00:00:00", "2024-03-29 01:00:00"]


def test_an_all_blank_date_column_stays_empty() -> None:
    lines = format_delimited(_dates([None, None])).splitlines()
    assert [ln.split(",")[0] for ln in lines[1:]] == ["", ""]


def test_date_only_text_round_trips_through_export_and_import(tmp_path: Path) -> None:
    src = tmp_path / "in.csv"
    src.write_text("Date,V\n2024-03-28,1\n2024-03-29,2\n2024-03-30,3\n", encoding="utf-8")
    first = import_csv(src)
    assert first.metadata["time_is_datetime"] is True
    sheet = _dates([float(t) for t in first.time])
    text = format_delimited(sheet)
    assert text.splitlines()[1:] == ["2024-03-28,0", "2024-03-29,1", "2024-03-30,2"]
    out = tmp_path / "out.csv"
    out.write_text(text, encoding="utf-8")
    again = import_csv(out)
    assert again.metadata["time_is_datetime"] is True
    np.testing.assert_allclose(again.time, first.time)


def test_comments_row_is_written_only_when_a_column_has_a_comment() -> None:
    cols = [ExportColumn("A", "K", "number", [1.0]), ExportColumn("B", "", "number", [2.0])]
    plain = ExportSheet("s", cols)
    assert format_delimited(plain) == "A,B\nK,\n1,2\n"  # nothing sent: bytes unchanged
    sheet = ExportSheet(
        "s",
        [
            ExportColumn("A", "K", "number", [1.0], "first line\nsecond line"),
            ExportColumn("B", "", "number", [2.0], "=HYPERLINK(1)"),
        ],
    )
    lines = format_delimited(sheet)
    assert lines == 'A,B\nK,\n"first line\nsecond line",\'=HYPERLINK(1)\n1,2\n'


def test_comments_row_in_excel_keeps_line_breaks_and_shifts_the_notes() -> None:
    sheet = ExportSheet(
        "s",
        [ExportColumn("A", "", "number", [1.0, 2.0], "a\nb")],
        notes=[ExportNote(1, 0, "n")],
    )
    ws = openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet]))).active
    assert [ws.cell(row=r, column=1).value for r in (1, 2, 3, 4)] == ["A", "a\nb", 1, 2]
    assert ws.cell(row=4, column=1).comment.text == "n"  # the note still sits on its own data cell


def test_comments_row_through_the_route() -> None:
    col = {"name": "A", "cells": [1.0], "comment": "why"}
    body = {"sheets": [{"name": "s", "columns": [col]}], "fmt": "csv"}
    got = client.post("/api/export/worksheet", json=body).content.decode("utf-8-sig")
    assert got == "A\nwhy\n1\n"
