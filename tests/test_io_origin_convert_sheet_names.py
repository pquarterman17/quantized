"""A batch conversion names a later sheet by its own tab, where the import proved one."""

from __future__ import annotations

from pathlib import Path

import numpy as np
import openpyxl
import pytest

from quantized.datastruct import DataStruct
from quantized.io import origin_convert
from quantized.io.table_export import _sheet_title


def _sheet(book: str, tab: str = "") -> DataStruct:
    meta = {"origin_book": book, **({"origin_sheet_name": tab} if tab else {})}
    return DataStruct(
        time=np.arange(3.0),
        values=np.arange(3.0).reshape(3, 1),
        labels=("y",),
        units=("",),
        metadata=meta,
    )


BOOKS = [_sheet("Bk", "Raw"), _sheet("Bk@2", "Fit: 300 K"), _sheet("Bk@3")]


def test_csv_names_say_the_tab_and_are_the_ones_planned() -> None:
    assert origin_convert.planned_outputs(BOOKS, "p", "csv") == [
        "p__Bk.csv",
        "p__Bk__Fit_ 300 K.csv",
        "p__Bk__sheet3.csv",
    ]


@pytest.mark.parametrize("fmt", ["csv", "xlsx"])
def test_the_files_written_carry_the_tab_names(tmp_path: Path, fmt: str) -> None:
    keep = [(ds, "Bk", k, {}) for k, ds in enumerate(BOOKS, 1)]
    report: dict[str, list[str]] = {"outputs": []}
    origin_convert._write(
        {"overwrite": False, "protected": []},
        keep, tmp_path, "p", fmt, report, tmp_path / "p.opju", BOOKS[0], [], {}, 3, None,
    )
    assert report["outputs"] == origin_convert.planned_outputs(BOOKS, "p", fmt)
    if fmt == "xlsx":
        book = openpyxl.load_workbook(tmp_path / "p__Bk.xlsx")
        assert book.sheetnames[:3] == ["Raw", "Fit_ 300 K", "Sheet3"]


def test_an_excel_title_is_short_unique_and_not_the_reserved_word() -> None:
    taken: set[str] = set()
    assert _sheet_title("History", taken) == "History (2)"
    long = "a" * 40
    assert [_sheet_title(long, taken), _sheet_title(long, taken)] == ["a" * 31, "a" * 27 + " (2)"]
