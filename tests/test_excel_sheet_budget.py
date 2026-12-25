"""The sheets of one workbook share a budget of blank padding cells."""

from __future__ import annotations

from pathlib import Path

import openpyxl
import pytest

from quantized.io import excel, excel_sheets
from quantized.io.excel_sheets import import_workbook_sheets


def _book(path: Path, sheets: int, *, stray: bool, rows: int = 100) -> Path:
    book = openpyxl.Workbook()
    book.remove(book.active)
    for i in range(sheets):
        ws = book.create_sheet(f"s{i}")
        ws.append(["x", "y"])
        for r in range(rows):
            ws.append([r, r * 2.0])
        if stray:  # 101 rows x 500 columns: about 50,000 padded cells
            ws.cell(row=1, column=500, value="note")
    book.save(path)
    return path


@pytest.fixture(autouse=True)
def _small_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(excel, "MAX_CELLS", 120_000)
    monkeypatch.setattr(excel_sheets, "MAX_CELLS", 120_000)


def test_sparse_sheets_share_one_budget(tmp_path: Path) -> None:
    books = import_workbook_sheets(_book(tmp_path / "a.xlsx", 5, stray=True), excel.import_excel)
    assert [b.metadata["sheet_name"] for b in books] == ["s0", "s1"]
    notes = books[0].metadata["notes"]
    assert [n for n in notes if "too large" in n] == [
        f"Sheet 's{i}' is too large to import (a far-off cell is the usual cause); "
        "not imported."
        for i in (2, 3, 4)
    ]
    assert not any("no numeric data" in n for n in notes)


def test_ordinary_sheets_do_not_use_the_budget_up(tmp_path: Path) -> None:
    """60 sheets x 202 filled cells is 100 times over a per-file cell count, and
    pads nothing."""
    path = _book(tmp_path / "a.xlsx", 60, stray=False, rows=2000)
    assert len(import_workbook_sheets(path, excel.import_excel)) == 60


def test_a_single_sheet_keeps_the_whole_per_sheet_limit(tmp_path: Path) -> None:
    path = _book(tmp_path / "a.xlsx", 1, stray=True, rows=200)  # 100,500 cells
    assert import_workbook_sheets(path, excel.import_excel)[0].values.shape[0] == 200
