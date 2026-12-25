"""Worksheet export then import is the identity for data (CSV, TSV, XLSX)."""

from __future__ import annotations

import csv
import datetime as dt
import io
import math
import random
import struct
from pathlib import Path

import numpy as np
import openpyxl
import pytest

from quantized.csv_safe import with_excel_bom
from quantized.datastruct import DataStruct
from quantized.io.consolidated import consolidate_csv
from quantized.io.datastruct_table import write_table
from quantized.io.delimited import import_csv
from quantized.io.excel import import_excel
from quantized.io.table_export import ExportColumn, ExportSheet, format_delimited, format_xlsx
from quantized.io.table_export_exact import write_row

FORMATS = ["csv", "tsv", "xlsx"]


def _num(name: str, cells: list, unit: str = "") -> ExportColumn:
    return ExportColumn(name, unit, "number", cells)


def _text(name: str, cells: list) -> ExportColumn:
    return ExportColumn(name, "", "text", cells)


def _date(name: str, cells: list) -> ExportColumn:
    return ExportColumn(name, "", "datetime", cells)


def _round_trip(tmp_path: Path, fmt: str, columns: list[ExportColumn]) -> DataStruct:
    sheet = ExportSheet("S", columns)
    path = tmp_path / f"a.{fmt}"
    if fmt == "xlsx":
        path.write_bytes(format_xlsx([sheet]))
        return import_excel(path)
    text = format_delimited(sheet, "," if fmt == "csv" else "\t")
    path.write_bytes(with_excel_bom(text).encode())
    return import_csv(path)


def _doubles(n: int) -> list[float]:
    rng = random.Random(7)
    out = [1e308, -1e-308, 5e-324, 0.1 + 0.2, 1121502917.8359098]
    while len(out) < n:
        v = struct.unpack("d", rng.randbytes(8))[0]
        if math.isfinite(v):
            out.append(v)
    return out


@pytest.mark.parametrize("fmt", FORMATS)
def test_every_double_comes_back_bit_for_bit(tmp_path: Path, fmt: str) -> None:
    values = _doubles(600)
    index = [float(i) for i in range(len(values))]
    data = _round_trip(tmp_path, fmt, [_num("Position", index), _num("Value", values)])
    assert data.values[:, 0].tolist() == values


def test_xlsx_full_precision_cells_stay_numbers() -> None:
    value = 0.1 + 0.2
    payload = format_xlsx([ExportSheet("S", [_num("Value", [value, 1.5])])])
    ws = openpyxl.load_workbook(io.BytesIO(payload)).active
    assert [c.value for c in ws["A"]] == ["Value", value, 1.5]
    assert [c.data_type for c in ws["A"]] == ["s", "n", "n"]


@pytest.mark.parametrize("fmt", ["csv", "tsv"])
def test_sub_millisecond_dates_are_not_truncated(tmp_path: Path, fmt: str) -> None:
    stamps = [1_700_000_000.123456, 1_700_000_001.000999, 1_700_000_002.5]
    data = _round_trip(tmp_path, fmt, [_date("t", stamps), _num("Value", [1, 2, 3])])
    assert data.time == pytest.approx(stamps, abs=5e-7)


@pytest.mark.parametrize("fmt", FORMATS)
def test_date_columns_with_blank_cells_keep_their_dates(tmp_path: Path, fmt: str) -> None:
    stamps = [1e9, None, None, 2e9, 3e9]
    want = [1e9, np.nan, np.nan, 2e9, 3e9]
    as_x = _round_trip(tmp_path, fmt, [_date("t", stamps), _num("Value", [1, 2, 3, 4, 5])])
    np.testing.assert_array_equal(as_x.time, want)
    assert as_x.metadata["time_is_datetime"] is True
    as_channel = _round_trip(
        tmp_path,
        fmt,
        [_num("Position", [1, 2, 3, 4, 5]), _date("t", stamps), _num("Value", [1, 2, 3, 4, 5])],
    )
    # Excel import puts a date column with many blanks after the other channels.
    order = ("Value", "t") if fmt == "xlsx" else ("t", "Value")
    assert as_channel.labels == order
    np.testing.assert_array_equal(as_channel.values[:, order.index("t")], want)


@pytest.mark.parametrize("fmt", FORMATS)
@pytest.mark.parametrize("unit", ["K", "%", ""])
def test_a_single_column_sheet_reimports(tmp_path: Path, fmt: str, unit: str) -> None:
    data = _round_trip(tmp_path, fmt, [_num("Temperature", [1.5, 2.0, 3.0], unit)])
    assert data.labels == ("Temperature",)
    assert data.units == (unit,)
    assert data.values[:, 0].tolist() == [1.5, 2.0, 3.0]
    assert data.time.tolist() == [1.0, 2.0, 3.0]


@pytest.mark.parametrize("fmt", ["csv", "tsv"])
@pytest.mark.parametrize("first", ["#", "% Co", "[Data]"])
def test_a_first_name_like_a_comment_keeps_the_header(
    tmp_path: Path, fmt: str, first: str
) -> None:
    data = _round_trip(tmp_path, fmt, [_num(first, [1, 2]), _num("Moment", [3, 4])])
    assert data.metadata["x_column_name"].startswith(first[0])
    assert data.labels == ("Moment",)
    assert data.time.tolist() == [1.0, 2.0]


@pytest.mark.parametrize("delimiter", [",", "\t"])
def test_rows_that_start_like_a_comment_are_not_lost(delimiter: str) -> None:
    sheet = ExportSheet("S", [_text("id", ["#1", "%2"]), _num("Value", [3, 4])])
    text = format_delimited(sheet, delimiter)
    rows = list(csv.reader(io.StringIO(text), delimiter=delimiter))
    assert rows == [["id", "Value"], ["#1", "3"], ["%2", "4"]]
    assert not any(line.startswith(("#", "%")) for line in text.splitlines())


def test_a_lone_data_heading_cell_is_quoted() -> None:
    assert format_delimited(ExportSheet("S", [_text("id", ["[DATA]"])])) == 'id\n"[DATA]"\n'


def test_a_percent_unit_after_a_blank_one_survives_tsv(tmp_path: Path) -> None:
    data = _round_trip(tmp_path, "tsv", [_num("x", [1, 2]), _num("y", [3, 4], "%")])
    assert data.units == ("%",)


def test_a_blank_row_keeps_its_place_in_tsv(tmp_path: Path) -> None:
    data = _round_trip(tmp_path, "tsv", [_num("x", [1, None, 3]), _num("y", [4, None, 6])])
    np.testing.assert_array_equal(data.time, [1, np.nan, 3])
    np.testing.assert_array_equal(data.values[:, 0], [4, np.nan, 6])


def test_ordinary_rows_are_written_as_before() -> None:
    sheet = ExportSheet("S", [_num("x", [1, None], "s"), _text("s", ["a,b", ""])])
    assert format_delimited(sheet) == 'x,s\ns,\n1,"a,b"\n,\n'


def test_xlsx_names_a_column_too_sparse_to_import(tmp_path: Path) -> None:
    sparse: list = [None] * 40
    sparse[3] = 1.5
    index = list(range(40))
    data = _round_trip(
        tmp_path, "xlsx", [_num("Position", index), _num("Sparse", sparse), _num("V", index)]
    )
    assert data.labels == ("V",)
    assert "Not imported (numbers in 10% of rows or fewer): 'Sparse'." in data.metadata["notes"]


@pytest.mark.parametrize("suffix", [".csv", ".tsv", ".xlsx"])
def test_convert_keeps_an_imported_files_text_columns(tmp_path: Path, suffix: str) -> None:
    source = tmp_path / "in.csv"
    source.write_text("Position,Label,Value\n1,aa,3\n2,bb,4\n")
    out = write_table([("S", import_csv(source))], tmp_path / f"out{suffix}")
    back = import_excel(out) if suffix == ".xlsx" else import_csv(out)
    assert back.metadata["text_columns"] == {"Label": ["aa", "bb"]}


def test_consolidated_csv_keeps_close_timestamps_apart() -> None:
    time = [1_700_000_000.1, 1_700_000_000.2]
    ds = DataStruct.create(time, [[1.0], [2.0]], labels=["v"], units=[""])
    rows = list(csv.reader(io.StringIO(consolidate_csv([(ds, "a")]))))
    assert [float(r[0]) for r in rows[1:]] == time


def test_a_row_is_checked_without_copying_the_whole_file() -> None:
    """getvalue() per row made export quadratic (40 000 rows took 20 s)."""

    class NoCopy(io.StringIO):
        def getvalue(self) -> str:
            raise AssertionError("copied the whole buffer for one row")

    out = NoCopy()
    write_row(out, csv.writer(out, lineterminator="\n"), ["#1", "2"], ",")
    write_row(out, csv.writer(out, lineterminator="\n"), ["3", "4"], ",")
    out.seek(0)
    assert out.read() == '"#1",2\n3,4\n'


def test_one_date_among_blanks_stays_text_not_a_channel(tmp_path: Path) -> None:
    book = openpyxl.Workbook()
    book.active.append(["x", "y", "Date"])
    book.active.append([1, 2, dt.date(2024, 1, 1)])
    for i in range(2, 51):
        book.active.append([i, i])
    book.save(tmp_path / "s.xlsx")
    data = import_excel(tmp_path / "s.xlsx")
    assert data.labels == ("y",)
    assert data.metadata["text_columns"]["Date"][0].startswith("2024-01-01")
