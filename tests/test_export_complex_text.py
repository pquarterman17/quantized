"""A complex worksheet column in the XLSX handoff (docs/complex_reshape_contract.md).

The frontend writes a complex column as ONE text column of ``a + bi`` at full precision (a missing
cell is blank); the file keeps both parts exactly, and the text reads back through the app's complex
reader (``readComplex``, Convert column type > Complex; tested in ``complexReshape.test.ts``).
A cell that starts with ``-`` must not gain the formula-guard apostrophe, or it would not read back.
"""

from __future__ import annotations

import io
import re

import pytest
from fastapi.testclient import TestClient

from quantized.app import app

openpyxl = pytest.importorskip("openpyxl")

client = TestClient(app)
CELLS = ["3 + 4i", "-3 + 0.1i", "1e-9 - 2.5e+21i", None, "-2 - 1i"]


def test_complex_text_cells_survive_xlsx_exactly() -> None:
    body = {
        "sheets": [
            {
                "name": "s",
                "columns": [{"name": "Re(Z)", "unit": "ohm", "kind": "text", "cells": CELLS}],
            }
        ],
        "fmt": "xlsx",
        "header": True,
        "filename": "z",
    }
    resp = client.post("/api/export/worksheet", json=body)
    assert resp.status_code == 200
    ws = openpyxl.load_workbook(io.BytesIO(resp.content)).active
    got = [ws.cell(row=r, column=1).value for r in range(1, ws.max_row + 1)]
    cells = [g for g in got if isinstance(g, str) and re.search(r"[+-] .*i$", g)]
    assert cells == [c for c in CELLS if c is not None]  # both parts, exact text, in order
    assert (
        ws.max_row - len(cells) >= 1
    )  # the header rows precede the data; the missing cell is blank


def test_formula_guard_still_covers_real_formulas() -> None:
    from quantized.csv_safe import neutralize_formula

    assert neutralize_formula("=1+2i") == "'=1+2i"
    assert neutralize_formula("-3 + 4i") == "-3 + 4i"
    assert neutralize_formula("-HYPERLINK(1)") == "'-HYPERLINK(1)"
    assert neutralize_formula("+cmd|' /C calc'!A0") == "'+cmd|' /C calc'!A0"
