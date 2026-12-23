"""SC1: an exported Excel formula gives the worksheet's number.

The wire fixture (``fixtures/wire/excel_formulas.json``, whose other half is
``worksheetFormulas.wire.test.ts``) is written to ``.xlsx`` through the route and read back twice:
the structure with openpyxl, and the numbers after a full recalculation in LibreOffice, an engine
that shares no code with ours. A formula has no cached value in our file, so the recalculated
number can only come from the formula.
"""

from __future__ import annotations

import io
import json
import math
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.io.table_export import ExportColumn, ExportFormula, ExportSheet, format_xlsx
from quantized.io.table_looks import ExportLooks

openpyxl = pytest.importorskip("openpyxl")
client = TestClient(app)

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "excel_formulas.json").read_text("utf-8")
)
CASES = FIXTURE["cases"]
#: Agreement of a recalculated cell with the worksheet's number, relative to its size.
REL_TOL = 1e-12
SOFFICE = shutil.which("soffice")


def _xlsx(case: dict[str, Any]) -> bytes:
    wire = case["wire"]
    sheet = {
        "name": "s",
        "columns": wire["columns"],
        "formulas": wire["formulas"],
        "looks": {"merges": wire["merges"]},
    }
    body = {"sheets": [sheet], "fmt": "xlsx", "header": case.get("header", False)}
    r = client.post("/api/export/worksheet", json=body)
    assert r.status_code == 200, r.text
    return r.content


def _above(case: dict[str, Any]) -> int:
    return 1 if case.get("header") else 0


def _dropped(case: dict[str, Any]) -> set[tuple[int, int]]:
    return {
        (r, c)
        for r0, c0, r1, c1 in case["wire"]["merges"]
        for r in range(r0, r1 + 1)
        for c in range(c0, c1 + 1)
        if (r, c) != (r0, c0)
    }


@pytest.mark.parametrize("case", CASES, ids=lambda c: c["name"])
def test_formulas_and_values_sit_where_the_wire_says(case: dict[str, Any]) -> None:
    ws = openpyxl.load_workbook(io.BytesIO(_xlsx(case))).active
    live = {(f["row"], f["col"]) for f in case["wire"]["formulas"]}
    written = {
        (c.row - 1 - _above(case), c.column - 1)
        for row in ws.iter_rows()
        for c in row
        if c.data_type == "f"
    }
    assert written == live  # the writer's own guard refuses none the frontend counted as live
    for k, col in enumerate(case["wire"]["columns"]):
        for r, v in enumerate(col["cells"]):
            if col["kind"] == "number" and (r, k) not in live | _dropped(case):
                assert ws.cell(row=r + 1 + _above(case), column=k + 1).value == v


@pytest.mark.skipif(SOFFICE is None, reason="LibreOffice is not installed")
def test_libreoffice_recalculates_the_worksheet_numbers(tmp_path: Path) -> None:
    (tmp_path / "out").mkdir()
    for i, case in enumerate(CASES):
        (tmp_path / f"c{i}.xlsx").write_bytes(_xlsx(case))
    subprocess.run(
        [
            str(SOFFICE),
            f"-env:UserInstallation={(tmp_path / 'profile').as_uri()}",
            "--headless",
            "--convert-to",
            "xlsx",
            "--outdir",
            str(tmp_path / "out"),
            *[str(tmp_path / f"c{i}.xlsx") for i in range(len(CASES))],
        ],
        check=True,
        capture_output=True,
        timeout=180,
    )
    for i, case in enumerate(CASES):
        ws = openpyxl.load_workbook(tmp_path / "out" / f"c{i}.xlsx", data_only=True).active
        for k, col in enumerate(case["wire"]["columns"]):
            if col["kind"] != "number":
                continue
            for r, want in enumerate(col["cells"]):
                if (r, k) in _dropped(case):
                    continue
                got = ws.cell(row=r + 1 + _above(case), column=k + 1).value
                where = f"{case['name']}: row {r}, column {col['name']}"
                assert isinstance(got, int | float), f"{where}: {got!r}"
                assert math.isclose(got, want, rel_tol=REL_TOL), f"{where}: {got} != {want}"


# The writer's own guard: the route is public, so it does not rely on the frontend's judgement.


def _formula_cell(kind: str, cells: list[float | str | None], text: str, merges: Any = ()) -> Any:
    n = len(cells)
    sheet = ExportSheet(
        "s",
        [ExportColumn("in", "", kind, cells), ExportColumn("out", "", "number", [7.0] * n)],
        formulas=[ExportFormula(0, 1, text)],
        looks=ExportLooks(merges=merges),
    )
    return openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet], header=False))).active["B1"].value


@pytest.mark.parametrize(
    ("kind", "cells", "text", "merges"),
    [
        ("time", [3600.0, 60.0], "=A1*2", ()),
        ("datetime", [86400.0, 0.0], "=A1*2", ()),
        ("text", ["high", "low"], "=A1*2", ()),
        ("number", [None, 1.0], "=A1*2", ()),
        ("number", [1.0, None, 3.0], "=SUM(A1:A3)", ()),
        ("number", [1.0, 2.0], "=A2*2", [(0, 0, 1, 0)]),
        ("number", [1.0, 2.0], "=SUM(A1:A2)", [(0, 0, 1, 0)]),
        ("number", [1.0, 2.0], "=A3*2", ()),
        ("number", [1.0, 2.0], "=SUM(A1:A9)", ()),
        ("number", [1.0, 2.0], "=C1*2", ()),
        ("number", [1.0, 2.0], "=A0*2", ()),
    ],
)
def test_the_writer_keeps_the_value_when_a_cell_read_is_no_plain_number(
    kind: str, cells: list[float | str | None], text: str, merges: Any
) -> None:
    assert _formula_cell(kind, cells, text, merges) == 7.0


def test_the_writer_keeps_the_formula_over_plain_numbers() -> None:
    assert _formula_cell("number", [1.0, 2.0], "=SUM(A1:A2)") == "=SUM(A1:A2)"
    assert _formula_cell("number", [1.0, 2.0], "=A1*2", [(0, 0, 1, 0)]) == "=A1*2"  # its first cell


def test_a_capital_e_exponent_is_a_number_not_a_cell() -> None:
    """``1E5`` once moved down with the references: under one header row it became ``1E6``."""
    sheet = ExportSheet(
        "s",
        [ExportColumn("a", "", "number", [2.0]), ExportColumn("b", "", "number", [2e5])],
        formulas=[ExportFormula(0, 1, "=A1*1E5")],
    )
    ws = openpyxl.load_workbook(io.BytesIO(format_xlsx([sheet]))).active
    assert ws["B2"].value == "=A2*1E5"
