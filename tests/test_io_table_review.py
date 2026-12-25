"""Import of sparse date columns and one column; export headers that look like comments."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import numpy as np
import openpyxl
import pytest

from quantized.csv_safe import with_excel_bom
from quantized.datastruct import DataStruct
from quantized.io.delimited import import_csv
from quantized.io.excel import import_excel
from quantized.io.excel_sheets import import_workbook_sheets
from quantized.io.table_export import ExportColumn, ExportSheet, format_delimited


def _book(tmp_path: Path, sheets: dict[str, list[list[object]]]) -> Path:
    book = openpyxl.Workbook()
    book.remove(book.active)
    for name, rows in sheets.items():
        ws = book.create_sheet(name)
        for row in rows:
            ws.append(row)
    book.save(tmp_path / "b.xlsx")
    return tmp_path / "b.xlsx"


def test_a_half_blank_date_column_does_not_move_the_channels_before_it(tmp_path: Path) -> None:
    rows: list[list[object]] = [["Field", "Checked on", "Moment"]]
    rows += [[i, dt.date(2024, 3, i) if i % 2 else None, 0.5 * i + 1] for i in range(1, 7)]
    data = import_excel(_book(tmp_path, {"S": rows}))
    assert data.labels == ("Moment", "Checked on")
    np.testing.assert_array_equal(data.values[:, 0], [0.5 * i + 1 for i in range(1, 7)])
    assert data.values[0, 1] == dt.datetime(2024, 3, 1, tzinfo=dt.UTC).timestamp()


def _round_trip(tmp_path: Path, fmt: str, columns: list[ExportColumn]) -> DataStruct:
    text = format_delimited(ExportSheet("S", columns), "," if fmt == "csv" else "\t")
    path = tmp_path / f"a.{fmt}"
    path.write_bytes(with_excel_bom(text).encode())
    return import_csv(path)


@pytest.mark.parametrize("fmt", ["csv", "tsv"])
@pytest.mark.parametrize("comment", ["# 3 nm Co", "% Co = 12", "#3"])
@pytest.mark.parametrize("names", [("T", "R", "K", "ohm"), ("Field", "Moment", "Oe", "emu")])
def test_a_comment_row_like_a_file_comment_keeps_names_and_units(
    tmp_path: Path, fmt: str, comment: str, names: tuple[str, str, str, str]
) -> None:
    x, y, xu, yu = names
    data = _round_trip(
        tmp_path,
        fmt,
        [ExportColumn(x, xu, "number", [1, 2], comment), ExportColumn(y, yu, "number", [3, 4])],
    )
    assert (data.metadata["x_column_name"], data.metadata["x_column_unit"]) == (x, xu)
    assert (data.labels, data.units) == ((y,), (yu,))


@pytest.mark.parametrize("blank", [1, 2])
def test_blank_rows_above_the_data_keep_short_names_in_tsv(tmp_path: Path, blank: int) -> None:
    gap: list[float | None] = [None] * blank
    data = _round_trip(
        tmp_path,
        "tsv",
        [
            ExportColumn("x", "s", "number", [*gap, 1, 2]),
            ExportColumn("y", "V", "number", [*gap, 3, 4]),
        ],
    )
    assert (data.metadata["x_column_name"], data.labels, data.units) == ("x", ("y",), ("V",))
    np.testing.assert_array_equal(data.time, [1, 2])


@pytest.mark.parametrize("name", ["T", "Temperature"])
def test_one_column_reads_the_unit_row_as_the_unit(tmp_path: Path, name: str) -> None:
    data = import_excel(_book(tmp_path, {"S": [[name], ["K"], [1], [2], [3]]}))
    assert (data.labels, data.units) == ((name,), ("K",))
    assert data.values[:, 0].tolist() == [1, 2, 3]


def test_a_note_sheet_is_not_a_one_point_dataset(tmp_path: Path) -> None:
    path = _book(
        tmp_path,
        {"Data": [["x", "y"], [1, 2], [2, 3], [3, 4]], "Notes": [["checked by AB"], [2024]]},
    )
    sheets = import_workbook_sheets(path, import_excel)
    assert [d.labels for d in sheets] == [("y",)]
    assert any("'Notes' has no numeric data" in n for n in sheets[0].metadata["notes"])
