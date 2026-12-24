"""Worksheet cells that store a formula (``cell_formulas``, ledger F-1538)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.cell_formulas import with_formula_cells
from quantized.io.origin_project.opju_blocks import DatasetHeader
from quantized.io.origin_project.opju_records import DatasetRecord

_NAN = float("nan")


def _record(name: str, values: list[float] | None, text: list[str] | None = None) -> Any:
    header = object.__new__(DatasetHeader)
    object.__setattr__(header, "name", name)
    vals = None if values is None else np.asarray(values, dtype=float)
    return DatasetRecord(header, "text_numeric", 0, values=vals, text=text)


def _solve(cell: str, *others: Any) -> tuple[float, str]:
    recs = [_record("B_F", [_NAN, _NAN], ["", cell]), *others]
    out, _changed = with_formula_cells(recs)
    assert out[0].values is not None and out[0].text is not None
    return float(out[0].values[1]), out[0].text[1]


_A = _record("B_A", [4.0, 9.0])
_C = _record("B_C", [2.0, 0.0])


@pytest.mark.parametrize(
    ("cell", "want"),
    [
        ("=1900/6", 1900 / 6),
        ("= 2*(3+4) - 1.5e1", -1.0),
        ("=-3+2", -1.0),
        ("=2-3-4", -5.0),
        ("=8/4/2", 1.0),
        ("=2*3^2", 18.0),
        ("=(A2-A1)/A1", 1.25),  # cells of the same sheet, rows from 1
        ("=A+C", 9.0),  # a bare column: the cell in the formula's own row
    ],
)
def test_a_formula_cell_gives_its_number(cell: str, want: float) -> None:
    got, text = _solve(cell, _A, _C)
    assert got == pytest.approx(want, rel=1e-15) and text == ""


@pytest.mark.parametrize(
    "cell",
    [
        "=A1/C2",  # division by zero
        "=A3",  # no such row
        "=A0",
        "=Z1",  # no such column
        "=F2",  # itself
        "=mean(A)",
        "=sin(1)",
        "=[Book2]Sheet1!A1",
        "=A1:A2",
        "=-2^2",  # the order of work is a convention
        "=2^3^2",
        "=(1+2",
        "=1 2",
        "=1e999",
        "=",
        "=" + "(" * 200 + "1" + ")" * 200,
        "=__import__('os')",
        "plain text",
    ],
)
def test_anything_else_keeps_its_text(cell: str) -> None:
    got, text = _solve(cell, _A, _C)
    assert np.isnan(got) and text == cell


def test_formulas_chain_and_a_circle_stays_text() -> None:
    a = _record("B_A", [_NAN, _NAN, 5.0], ["=A2*2", "=A3+1", ""])
    b = _record("B_B", [_NAN, _NAN], ["=C1", ""])
    c = _record("B_C", [_NAN], ["=B1"])
    out, changed = with_formula_cells([a, b, c])
    assert out[0].values is not None and out[0].values.tolist() == [12.0, 6.0, 5.0]
    assert out[1].text == ["=C1", ""] and out[2].text == ["=B1"] and changed == ["B_A"]


def test_a_name_two_columns_share_or_another_sheet_is_not_read() -> None:
    other_sheet = _record("B_A@2", [1.0, 2.0])
    assert _solve("=A1", other_sheet)[1] == "=A1"
    assert _solve("=A1", _A, _record("B_A", [7.0]))[1] == "=A1"
    assert _solve("=A1", _A, _record("B_A1", [7.0]))[1] == "=A1"  # column A1, or row 1 of A


def test_a_text_only_column_becomes_numbers_and_other_text_stays() -> None:
    out, changed = with_formula_cells([_record("B_F", None, ["=6/4", "", "note"])])
    assert changed == ["B_F"] and out[0].text == ["", "", "note"]
    np.testing.assert_array_equal(out[0].values, [1.5, _NAN, _NAN])


def test_records_without_a_formula_come_back_as_they_are() -> None:
    recs = [_A, _record("B_T", None, ["a", "b"])]
    out, changed = with_formula_cells(recs)
    assert changed == [] and all(x is y for x, y in zip(out, recs, strict=True))


@pytest.mark.realdata
def test_realdata_a_formula_column_is_data() -> None:
    """Origin's own values (COM, 2026-12-23): ``Book1_F`` rows 1, 8 and 57 are ``=1900/6``."""
    path = (
        origin_corpus_dir()
        / "public/pdalcastel_IAV_Infection_CC3D_MaBoSS_2026/results_and_plots"
        / "likelihood_profile.opju"
    )
    if not has_project(path):
        pytest.skip("public Origin corpus project not present")
    book = next(b for b in read_origin_books(path) if b.metadata["origin_book"] == "Book1")
    k = book.metadata["origin_column_names"].index("F")
    rows = np.flatnonzero(np.isfinite(book.values[:, k]))
    assert rows.tolist() == [0, 7, 56] and book.values[56, k] == 316.6666666666667
    assert "F" not in (book.metadata.get("origin_text_columns") or {})
