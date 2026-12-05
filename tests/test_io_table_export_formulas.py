"""Cell formulas in the Excel export: a formula only where Excel computes the same thing.

The header rows above the data (preamble, Long Name, Units, Comments) shift every address, so
each test reads the file back and checks the formula sits in the cell its value would be and
points at the right cells.
"""

from __future__ import annotations

import io

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.table_export import (
    ExportColumn,
    ExportFormula,
    ExportSheet,
    format_delimited,
    format_xlsx,
)

openpyxl = pytest.importorskip("openpyxl")
client = TestClient(app)


def _sheet(formulas: list[ExportFormula], *, unit: str = "T", comment: str = "") -> ExportSheet:
    cols = [
        ExportColumn("field", unit, "number", [1.0, 2.0, 3.0, 4.0], comment),
        ExportColumn("double", "", "number", [2.0, 4.0, 6.0, 8.0]),
    ]
    return ExportSheet("run", cols, formulas=formulas)


def _read(sheet: ExportSheet, header: bool = True):
    return openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet], header=header))).active


def test_formula_lands_below_the_header_rows_with_shifted_addresses() -> None:
    ws = _read(_sheet([ExportFormula(1, 1, "=A2*2"), ExportFormula(3, 1, "=SUM(A1:A4)")]))
    # Long Name row + Units row: data row k is sheet row k + 3 (1-based), so data A2 is sheet A4.
    assert ws["A3"].value == 1.0 and ws["A4"].value == 2.0
    assert ws["B4"].value == "=A4*2"
    assert ws["B6"].value == "=SUM(A3:A6)"
    assert ws["B3"].value == 2.0  # a cell without a formula keeps its value


def test_the_shift_follows_the_header_rows_that_are_there() -> None:
    no_units = _read(_sheet([ExportFormula(0, 1, "=A1+1")], unit=""))  # Long Name row only
    assert no_units["B2"].value == "=A2+1"
    with_comment = _read(_sheet([ExportFormula(0, 1, "=A1+1")], comment="note"))  # + Comments row
    assert with_comment["B4"].value == "=A4+1"
    no_header = _read(_sheet([ExportFormula(0, 1, "=A1+1")]), header=False)
    assert no_header["B1"].value == "=A1+1"


def test_absolute_marks_stay() -> None:
    ws = _read(_sheet([ExportFormula(2, 1, "=$A$1*A3")]))
    assert ws["B5"].value == "=$A$3*A5"


@pytest.mark.parametrize(
    "text",
    [
        "=A1**2",
        "=A1%2",
        "=IF(A1>1,1,0)",
        '=A1&"x"',
        "=Sheet2!A1",
        '=HYPERLINK("x")',
        "=A1+B",
        "A1+1",
        "=",
    ],
)
def test_anything_outside_the_closed_grammar_keeps_the_value(text: str) -> None:
    ws = _read(_sheet([ExportFormula(1, 1, text)]))
    assert ws["B4"].value == 4.0


def test_csv_and_tsv_write_values_only() -> None:
    sheet = _sheet([ExportFormula(1, 1, "=A2*2")])
    for delim in (",", "\t"):
        assert "=" not in format_delimited(sheet, delim)


def test_route_carries_formulas() -> None:
    body = {
        "fmt": "xlsx",
        "sheets": [
            {
                "name": "run",
                "columns": [{"name": "a", "cells": [1, 2]}, {"name": "b", "cells": [2, 4]}],
                "formulas": [{"row": 1, "col": 1, "text": "=A2*2"}],
            }
        ],
    }
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200
    ws = openpyxl.load_workbook(io.BytesIO(r.content)).active
    assert ws["B3"].value == "=A3*2"  # one Long Name row above the data
