"""File-derived text stays inert in every file the app writes."""

from __future__ import annotations

import csv
import io
from pathlib import Path

import matplotlib
import numpy as np
import openpyxl
import pytest
from matplotlib.backends.backend_pdf import PdfPages
from matplotlib.text import Text

import quantized.api as qz
from quantized.calc.figure_render import render_scope
from quantized.csv_safe import safe_comment_line
from quantized.datastruct import DataStruct
from quantized.io._column_marker import column_marker, find_marker
from quantized.io.convert_flat import format_csv, format_xy
from quantized.io.table_export import ExportColumn, ExportSheet, format_delimited, format_xlsx
from quantized.io.table_pdf import format_pdf

_SHEET = ExportSheet(
    name="s",
    columns=[ExportColumn(name="a", unit="", kind="number", cells=[1.0])],
    preamble=("# note,=1+1\n=2+2", "=3+3"),
)


def _formula_cells(text: str, sep: str = ",") -> list[str]:
    return [c for row in csv.reader(io.StringIO(text), delimiter=sep) for c in row if c[:1] == "="]


def test_preamble_lines_cannot_start_a_formula() -> None:
    for sep in (",", "\t", ";"):
        assert _formula_cells(format_delimited(_SHEET, sep), sep) == []
    ws = openpyxl.load_workbook(io.BytesIO(format_xlsx([_SHEET]))).active
    assert [c.coordinate for row in ws.iter_rows() for c in row if c.data_type == "f"] == []


def _hostile() -> DataStruct:
    return DataStruct(
        time=np.array([0.0]),
        values=np.array([[1.0]]),
        labels=("y",),
        units=("",),
        metadata={"sample": "x,=1+1\n=2+2"},
    )


def test_converter_comment_lines_stay_one_inert_line() -> None:
    assert _formula_cells(format_csv(_hostile(), "d\n=4+4").decode("utf-8-sig")) == []
    xy = format_xy(_hostile(), "d\n=4+4").decode("utf-8")
    assert all(line.startswith("#") or line[:1].isdigit() for line in xy.splitlines())


def test_the_column_roles_line_is_inert_and_still_decodes() -> None:
    hostile = 'a,=1+1;=2+2,"'
    ds = DataStruct(
        time=np.array([0.0]),
        values=np.array([[1.0]]),
        labels=(hostile,),
        units=("",),
        metadata={"origin_column_names": ["B"], "column_comments": {"B": hostile}},
    )
    line = column_marker(ds)
    assert line is not None
    for sep in (",", ";", "\t"):
        assert safe_comment_line(line, sep) == line
    payload = find_marker([line])
    assert payload is not None
    assert payload["labels"] == [hostile] and payload["column_comments"] == {"B": hostile}


def test_a_user_tex_setting_does_not_reach_a_render() -> None:
    with matplotlib.rc_context({"text.usetex": True}), render_scope({"text.usetex": True}):
        assert matplotlib.rcParams["text.usetex"] is False


def test_a_pdf_table_ignores_a_user_tex_setting(monkeypatch: pytest.MonkeyPatch) -> None:
    drawn: list[bool] = []
    monkeypatch.setattr(PdfPages, "savefig", lambda _self, fig: drawn.extend(
        t.get_usetex() for t in fig.findobj(Text)))
    with matplotlib.rc_context({"text.usetex": True}):
        format_pdf([_SHEET])
    assert drawn and not any(drawn)


def test_many_long_comma_bearing_names_keep_their_column_roles(tmp_path: Path) -> None:
    """Ordinary separators must not eat the line's capacity."""
    n = 400
    letters = [f"C{i}" for i in range(n)]
    labels = tuple(f"Moment, sample {i}, run; final" for i in range(n))
    ds = DataStruct(
        time=np.array([0.0, 1.0]),
        values=np.ones((2, n)),
        labels=labels,
        units=("",) * n,
        metadata={
            "origin_column_names": letters,
            "column_comments": {c: "a, b; c" for c in letters},
        },
    )
    line = column_marker(ds)
    assert line is not None
    for name in ("w.csv", "w.tsv", "w.xlsx"):
        back = qz.load(qz.save_table(ds, tmp_path / name))
        assert back.metadata["column_comments"] == ds.metadata["column_comments"], name
