"""Label rows in the worksheet export (W5): extra header rows under the Comments row.

A sheet with none exports byte for byte as before; with some, CSV, TSV and Excel
carry each row, in order. Synthetic data only.
"""

from __future__ import annotations

import io
import zipfile

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.table_export import (
    ExportColumn,
    ExportLabelRow,
    ExportSheet,
    format_delimited,
    format_xlsx,
)

client = TestClient(app)


def _cols() -> list[ExportColumn]:
    return [
        ExportColumn("A", "K", "number", [1.0, 2.0]),
        ExportColumn("B", "", "number", [3.0, 4.0], comment="note"),
    ]


def _with(rows: tuple[ExportLabelRow, ...]) -> ExportSheet:
    return ExportSheet("s", _cols(), label_rows=rows)


def _xlsx_parts(blob: bytes) -> dict[str, bytes]:
    """An .xlsx's parts minus its creation stamp. openpyxl writes the wall-clock
    time into docProps/core.xml and every zip entry's header, so two workbooks
    written either side of a second boundary differ in bytes but not in content."""
    with zipfile.ZipFile(io.BytesIO(blob)) as z:
        return {n: z.read(n) for n in z.namelist() if n != "docProps/core.xml"}


def test_no_label_rows_is_the_usual_export() -> None:
    plain = ExportSheet("s", _cols())
    assert format_delimited(_with(())) == format_delimited(plain)
    assert _xlsx_parts(format_xlsx([_with(())])) == _xlsx_parts(format_xlsx([plain]))
    assert format_delimited(plain).splitlines()[:3] == ["A,B", "K,", ",note"]


def test_label_rows_follow_the_comments_row_in_order() -> None:
    rows = (ExportLabelRow("Temp", ["300 K", ""]), ExportLabelRow("Sample", ["", "S2"]))
    lines = format_delimited(_with(rows)).splitlines()
    assert lines[:5] == ["A,B", "K,", ",note", "300 K,", ",S2"]
    assert lines[5] == "1,3"
    tsv = format_delimited(_with(rows), "\t").splitlines()
    assert tsv[3:5] == ["300 K\t", "\tS2"]


def test_a_label_cell_that_starts_a_formula_is_neutralized() -> None:
    out = format_delimited(_with((ExportLabelRow("x", ["=1+1", "ok"]),)))
    assert not out.splitlines()[3].startswith("=")


def test_excel_writes_the_rows_above_the_data_and_keeps_notes_on_their_cells() -> None:
    openpyxl = pytest.importorskip("openpyxl")
    from quantized.io.table_export import ExportNote

    rows = (ExportLabelRow("Temp", ["300 K", ""]),)
    sheet = ExportSheet("s", _cols(), notes=[ExportNote(1, 1, "n")], label_rows=rows)
    ws = openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet]))).active
    assert [c.value for c in ws[4]] == ["300 K", None]
    assert ws.cell(row=5, column=1).value == 1.0
    # the note sits on its data cell, below the three header rows and the label row
    assert ws.cell(row=6, column=2).comment.text == "n"


def test_a_label_row_must_have_one_cell_per_column() -> None:
    with pytest.raises(ValueError, match="label row"):
        format_delimited(_with((ExportLabelRow("Temp", ["only one"]),)))


def _post(label_rows: list[dict[str, object]] | None) -> object:
    col = {"name": "A", "unit": "", "kind": "number", "cells": [1, 2]}
    sheet: dict[str, object] = {"name": "s", "columns": [col]}
    if label_rows is not None:
        sheet["label_rows"] = label_rows
    return client.post("/api/export/worksheet", json={"sheets": [sheet], "fmt": "csv"})


def _lines(resp: object) -> list[str]:
    return resp.text.lstrip("﻿").splitlines()  # type: ignore[attr-defined]


def test_route_takes_label_rows_and_the_default_body_is_unchanged() -> None:
    plain = _post(None)
    assert plain.status_code == 200  # type: ignore[attr-defined]
    assert _lines(plain)[:2] == ["A", "1"]
    assert _post([]).content == plain.content  # type: ignore[attr-defined]
    with_rows = _post([{"name": "T", "cells": ["300"]}])
    assert _lines(with_rows)[:3] == ["A", "300", "1"]
    bad = _post([{"name": "T", "cells": ["1", "2"]}])
    assert bad.status_code in (400, 422)  # type: ignore[attr-defined]
