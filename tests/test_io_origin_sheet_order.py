"""The sheet's column order is a view-only record (F-570): proven order, no channel moves."""

from __future__ import annotations

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opj_books import _build_book
from quantized.io.origin_project.sheet_order import sheet_column_order
from quantized.io.origin_project.windows import BookMeta, ColumnMeta


def test_opju_lettered_sheet_is_ordered_by_lettering() -> None:
    got = sheet_column_order("origin_opju", ["C", "A", "AA", "B"], ["Z"], {})
    assert got == ["A", "B", "C", "Z", "AA"]


def test_opju_with_a_typed_name_is_not_ordered() -> None:
    assert sheet_column_order("origin_opju", ["A", "Wave."], ["B"], {}) is None
    assert sheet_column_order("origin_opju", ["B", "A"], [], {}) == ["A", "B"]  # F-590
    assert sheet_column_order("origin_opju", ["A"], [], {}) is None


def test_opj_keeps_the_windows_order_even_when_a_column_was_moved() -> None:
    meta = dict.fromkeys(["A", "B", "E", "C", "D"])
    assert sheet_column_order("origin_opj", ["A", "C", "D", "E"], ["B"], meta) == [
        "A",
        "B",
        "E",
        "C",
        "D",
    ]
    assert sheet_column_order("origin_opj", ["A", "C"], ["B"], {"A": 1}) is None


def test_the_record_rides_the_book_and_channels_stay_in_the_importers_order() -> None:
    cols = [("C", np.array([3.0])), ("A", np.array([1.0]))]
    text = [("B", ["t"])]
    meta = {"A": ColumnMeta("A", "X"), "B": ColumnMeta("B", "Y"), "C": ColumnMeta("C", "Y")}
    ds = _build_book(
        "Book1",
        cols,
        {"Book1": BookMeta("Book1", "Book1", meta)},
        [],
        source_format="origin_opju",
        text_cols=text,
    )
    assert ds.metadata["origin_column_order"] == ["A", "B", "C"]
    assert ds.metadata["origin_column_names"] == ["C"]  # channel numbers untouched
    no_text = _build_book(
        "Book1", cols, {"Book1": BookMeta("Book1", "Book1", meta)}, [], source_format="origin_opju"
    )
    assert "origin_column_order" not in no_text.metadata


@pytest.mark.realdata
def test_realdata_epoxy_time_column_stands_second() -> None:
    from quantized.io.origin_project.opju import build_opju_books, parse_opju

    p = (
        origin_corpus_dir()
        / "public/Swicano_Origin_scripts/Temperature Profile analysis/2x glass Epoxy 160mW.opju"
    )
    if not has_project(p):
        pytest.skip("corpus project absent")
    book = next(
        b for b in build_opju_books(parse_opju(p)) if b.metadata["origin_book"] == "A2xglassEpoxy"
    )
    order = book.metadata["origin_column_order"]
    assert order.index("B") == 1 and "B" in book.metadata["origin_text_columns"]
