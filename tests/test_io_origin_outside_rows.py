"""Rows outside a column's displayed range (ledger F-1530, F-1532).

Origin keeps such a cell's value and hides it from cells, statistics and plots; quantized imports
a number as a masked cell of its own column (``CELL_MASK_KEY``), an X keeps its number (Origin's
plot uses it), and a text or complex cell is left blank and counted. Which rows are displayed is
the window record's say, in ``.opj`` as in ``.opju``. All bytes are synthetic.
"""

from __future__ import annotations

import struct
from pathlib import Path

import numpy as np
import pytest

from origin_opj_fixtures import (
    COMPLEX,
    DOUBLE,
    TEXT,
    TEXT_NUMERIC,
    dataset,
    dataset_header,
    label_block,
    project,
    prop_block,
    sheet_header,
    text_cell,
    tn_blank_old,
    tn_number,
    tn_text,
    window_header,
)
from quantized.datastruct import DataStruct
from quantized.io.origin_convert_checks import book_notes, book_problems
from quantized.io.origin_dates import DAY, EPOCH_DAY, convert_book
from quantized.io.origin_project import read_origin_books
from quantized.io.origin_project.opju_records import decode_record, find_headers
from quantized.io.origin_project.opju_worksheet import scan_worksheet
from quantized.io.origin_project.outside_rows import split_rows, with_outside_rows
from quantized.io.origin_project.writer import opj_bytes
from quantized.row_sidecars import CELL_MASK_KEY

nan = np.nan
INT16 = (0x01, 0x68, 2)


def _doubles(*v: float) -> bytes:
    return np.array(v, dtype="<f8").tobytes()


def _opj(
    tmp_path: Path,
    kind: tuple[int, int, int],
    cells: bytes,
    header: tuple[int, int],
    record: tuple[int, int],
    *,
    x_record: tuple[int, int] = (0, 6),
    n: int = 6,
) -> DataStruct:
    """Book1 with X 1..n and column B whose dataset header and window record state ``header`` /
    ``record``."""
    windows = (
        window_header("Book1")
        + sheet_header("Sheet1", cols=2, rows=n)
        + prop_block("A", 3, DOUBLE, rows=x_record)
        + label_block("Time", "s")
        + prop_block("B", 0, kind, rows=record)
        + label_block("Signal", "V")
    )
    blob = project(
        [
            dataset(
                dataset_header("Book1_A", DOUBLE, total=n, used=n),
                _doubles(*(float(k) for k in range(1, n + 1))),
            ),
            dataset(
                dataset_header("Book1_B", kind, total=n, used=header[1], first=header[0]), cells
            ),
        ],
        windows,
    )
    p = tmp_path / "p.opj"
    p.write_bytes(blob)
    (book,) = read_origin_books(p)
    return book


SIX = _doubles(10, 20, 30, 40, 50, 60)


# ── .opj: the window record decides ──────────────────────────────────────────


def test_an_opj_header_range_left_by_an_operation_hides_nothing(tmp_path: Path) -> None:
    """Origin (COM): header 10..20 with a full record shows all rows."""
    book = _opj(tmp_path, DOUBLE, SIX, header=(2, 4), record=(0, 6))
    assert book.values[:, 0].tolist() == [10, 20, 30, 40, 50, 60]
    assert CELL_MASK_KEY not in book.metadata


def test_an_opj_header_range_no_longer_blanks_a_leading_zero_of_an_integer(
    tmp_path: Path,
) -> None:
    """An integer has no blank, so a leftover header range read its zeros as unfilled rows."""
    cells = np.array([0, 0, 3, 4, 0, 0], dtype="<i2").tobytes()
    book = _opj(tmp_path, INT16, cells, header=(2, 4), record=(0, 6))
    assert book.values[:, 0].tolist() == [0, 0, 3, 4, 0, 0]


def test_an_opj_displayed_range_masks_the_numbers_outside_it(tmp_path: Path) -> None:
    book = _opj(tmp_path, DOUBLE, SIX, header=(0, 6), record=(2, 4))
    np.testing.assert_array_equal(book.values[:, 0], [nan, nan, 30, 40, nan, nan])
    assert book.metadata[CELL_MASK_KEY] == {"0": [10.0, 20.0, "", "", 50.0, 60.0]}
    assert book.time.tolist() == [1, 2, 3, 4, 5, 6]
    assert book.metadata["origin_worksheet_losses"] == {
        "masked_rows": {"count": 1, "columns": ["B"]}
    }
    omissions = book.metadata["origin_data_diagnostics"]["omissions"]
    assert any(o.startswith("1 column(s) with numbers outside their displayed") for o in omissions)
    # a note of a conversion, never a reason to refuse the book
    assert book_problems(book) == [] and len(book_notes(book)) == 1


def test_an_opj_x_column_keeps_the_numbers_outside_its_range(tmp_path: Path) -> None:
    """Origin's plot draws every point at its stored X whatever the X column's range is."""
    book = _opj(tmp_path, DOUBLE, SIX, header=(0, 6), record=(0, 6), x_record=(2, 4))
    assert book.time.tolist() == [1, 2, 3, 4, 5, 6]
    assert CELL_MASK_KEY not in book.metadata
    assert book.metadata["origin_worksheet_losses"]["masked_rows"]["columns"] == ["A"]
    (note,) = book_notes(book)
    assert note == (
        "1 column(s) with numbers outside Origin's displayed rows "
        "(left out of the output; an X column's are kept): A"
    )


def test_a_later_x_column_keeps_the_numbers_outside_its_range(tmp_path: Path) -> None:
    """An X Y X Y sheet: C is the X of D, so masking it would take points of D that Origin draws."""
    names, codes = "ABCD", (3, 0, 3, 0)
    records = [(0, 6), (2, 4), (2, 4), (0, 6)]
    stored = [[c * 10.0 + k for k in range(1, 7)] for c in range(4)]
    windows = window_header("Book1") + sheet_header("Sheet1", cols=4, rows=6)
    for name, code, rows in zip(names, codes, records, strict=True):
        windows += prop_block(name, code, DOUBLE, rows=rows) + label_block(name, "")
    blob = project(
        [
            dataset(dataset_header(f"Book1_{c}", DOUBLE, total=6, used=6), _doubles(*v))
            for c, v in zip(names, stored, strict=True)
        ],
        windows,
    )
    p = tmp_path / "xyxy.opj"
    p.write_bytes(blob)
    (book,) = read_origin_books(p)
    assert book.metadata["column_designations"]["C"] == "X"
    assert book.values[:, 1].tolist() == stored[2]
    np.testing.assert_array_equal(book.values[:, 0], [nan, nan, 13, 14, nan, nan])  # B is a Y
    assert book.metadata[CELL_MASK_KEY] == {"0": [11.0, 12.0, "", "", 15.0, 16.0]}
    assert book.metadata["origin_worksheet_losses"]["masked_rows"]["columns"] == ["B", "C"]


def test_opj_text_and_number_cells_outside_the_range(tmp_path: Path) -> None:
    cells = (
        tn_text("top") + tn_number(2) + tn_text("in") + tn_number(4) + tn_number(5) + tn_blank_old()
    )
    book = _opj(tmp_path, TEXT_NUMERIC, cells, header=(0, 6), record=(2, 4))
    np.testing.assert_array_equal(book.values[:, 0], [nan, nan, nan, 4, nan, nan])
    assert book.metadata[CELL_MASK_KEY] == {"0": ["", 2.0, "", "", 5.0]}
    assert list(book.metadata["origin_text_columns"].values())[0][:4] == ["", "", "in", "4"]
    losses = book.metadata["origin_worksheet_losses"]
    assert set(losses) == {"masked_rows", "stale_cells"}


def test_opj_text_and_complex_cells_outside_the_range_are_counted(tmp_path: Path) -> None:
    text = b"".join(text_cell(t, TEXT[2]) for t in ("a", "b", "c", "d", "", ""))
    book = _opj(tmp_path, TEXT, text, header=(0, 4), record=(1, 3))
    assert list(book.metadata["origin_text_columns"].values())[0][:4] == ["", "b", "c", ""]
    details = book.metadata["origin_data_diagnostics"]["details"]
    hidden = [d for d in details if d["category"] == "hidden"]
    assert hidden == [
        {
            "category": "hidden",
            "dataset": "Book1_B",
            "reason": "2 text or complex cell(s) outside its displayed rows",
        }
    ]
    pairs = _doubles(1, 1, 2, 2, 3, 3, 4, 4, 0, 0, 0, 0)
    book = _opj(tmp_path, COMPLEX, pairs, header=(0, 6), record=(1, 3))
    np.testing.assert_array_equal(book.values[:4, 0], [nan, 2, 3, nan])
    assert book.metadata["origin_worksheet_losses"] == {
        "stale_cells": {"count": 1, "columns": ["B"]}
    }


@pytest.mark.parametrize("record", [(0, 0), (4, 4)])
def test_an_opj_record_that_states_no_rows_leaves_the_header(
    tmp_path: Path, record: tuple[int, int]
) -> None:
    book = _opj(tmp_path, DOUBLE, SIX, header=(2, 4), record=record)
    assert book.values[:, 0].tolist() == [10, 20, 30, 40, 50, 60]


def test_an_older_export_with_the_template_s_rows_is_read_whole(tmp_path: Path) -> None:
    """Every export up to v0.60 stated the template's 161 rows: no range anybody set."""
    t = np.arange(300, dtype=float)
    raw = bytearray(opj_bytes([DataStruct(time=t, values=t[:, None], labels=("y",), units=("",))]))
    rows = np.array([0, 300], dtype="<u4").tobytes()
    at = raw.find(b"\x10\x00\x00\x00")
    patched = 0
    while at >= 0:
        if raw[at + 7 : at + 15] == rows and raw[at + 6] == 0x0B:
            raw[at + 7 : at + 15] = np.array([0, 161], dtype="<u4").tobytes()
            patched += 1
        at = raw.find(b"\x10\x00\x00\x00", at + 1)
    assert patched == 2
    p = tmp_path / "old.opj"
    p.write_bytes(bytes(raw))
    (book,) = read_origin_books(p)
    assert np.array_equal(book.values[:, 0], t) and CELL_MASK_KEY not in book.metadata


# ── the shared rule ──────────────────────────────────────────────────────────


def _pre_v034_export(ds: DataStruct) -> bytes:
    """``ds`` as exports before v0.34 wrote it: the dataset header and the window block both claim
    the template's 161 rows whatever the column holds (as files that code wrote do)."""
    from quantized.io.origin_project.container import walk_blocks
    from quantized.io.origin_project.opj_datasets import parse_dataset_header
    from quantized.io.origin_project.writer_blocks import _PROP_519, is_template_block

    raw = bytearray(opj_bytes([ds]))
    heads = blocks = 0
    for _size, payload in list(walk_blocks(bytes(raw))):
        old = bytearray(payload)
        if parse_dataset_header(payload) is not None:
            old[0x1D:0x25] = struct.pack("<II", 0, 161)
            heads += 1
        elif len(payload) == len(_PROP_519):
            old[7:15] = _PROP_519[7:15]
            if not is_template_block(bytes(old)):
                continue
            blocks += 1
        at = raw.find(payload)
        raw[at : at + len(payload)] = old
    assert heads == blocks == 1 + ds.values.shape[1]
    return bytes(raw)


@pytest.mark.parametrize("n", [100, 300, 1000])
def test_the_zeros_at_the_end_of_an_older_export_are_the_users(tmp_path: Path, n: int) -> None:
    """Rows of zero bytes past the used-row end are unfilled only where that end is evidence: an X
    swept down to 0 lost its last point, a Y its zeros, with no note (review of F-1541)."""
    x = np.linspace(n - 1, 0, n)
    y = np.where(np.arange(n) < n - 50, 1.0 + np.arange(n), 0.0)
    ds = DataStruct(time=x, values=np.column_stack([y, y + 1]), labels=("y", "z"), units=("", ""))
    p = tmp_path / "old.opj"
    p.write_bytes(_pre_v034_export(ds))
    (book,) = read_origin_books(p)
    np.testing.assert_array_equal(book.time, x)
    np.testing.assert_array_equal(book.values, ds.values)


def test_split_rows() -> None:
    v = np.array([1.0, 2.0, 3.0, 4.0, 5.0, nan])
    shown, outside = split_rows(v, 1, 3)
    np.testing.assert_array_equal(shown, [nan, 2, 3, nan, nan])
    assert outside is not None
    np.testing.assert_array_equal(outside, [1, nan, nan, 4, 5])
    assert split_rows(v, 0, 6)[1] is None
    # zeros up to the end of the allocation are unfilled storage; a zero before a value is not
    shown, outside = split_rows(np.array([1.0, 0.0, 7.0, 0.0, 0.0]), 0, 1)
    assert outside is not None and outside.tolist()[1:] == [0.0, 7.0]
    assert split_rows(np.array([1.0, 0.0, 0.0]), 0, 1)[1] is None
    # an integer column's zeros above the begin say nothing by themselves
    assert split_rows(np.array([0.0, 0.0, 7.0]), 2, 3, no_blank=True)[1] is None
    assert split_rows(np.array([0.0, 1.0, 7.0]), 2, 3, no_blank=True)[1] is not None


def test_a_masked_date_waits_in_seconds_like_the_cells_beside_it() -> None:
    ds = DataStruct(
        time=np.arange(3.0),
        values=np.array([[EPOCH_DAY], [EPOCH_DAY + 1], [nan]]),
        labels=("When",),
        units=("",),
        metadata={"origin_column_names": ["B"], "x_column_name": "A"},
    )
    ds = with_outside_rows(ds, [("B", np.array([nan, nan, EPOCH_DAY + 2]))])
    out = convert_book(ds, {"B": "datetime"})
    assert out.values[1, 0] == DAY
    assert out.metadata[CELL_MASK_KEY] == {"0": ["", "", 2 * DAY]}


# ── .opju ────────────────────────────────────────────────────────────────────


def test_opju_numbers_outside_the_range_are_kept_for_the_mask() -> None:
    from test_io_origin_opju_records import DBL, dataset, project, seg_fpc

    cells = [1.5, 2.5, 3.5, 4.5, 5.5]
    blob = project(dataset("Book1_B", seg_fpc(cells), kind=DBL, total=5, used=2, size=8))
    (h,) = find_headers(blob)
    rec = decode_record(blob, h)
    assert rec.values is not None
    np.testing.assert_array_equal(rec.values, [1.5, 2.5, nan, nan, nan])
    np.testing.assert_array_equal(rec.extra["outside_values"], [nan, nan, 3.5, 4.5, 5.5])
    scan = scan_worksheet(blob)
    assert scan.losses["Book1"]["masked_rows"] == ["B"] and "stale_cells" not in rec.extra
    assert [n for n, _ in scan.outside] == ["Book1_B"]


@pytest.mark.parametrize("last", [np.inf, -np.inf])
def test_an_infinity_in_the_last_row_survives_an_export(tmp_path: Path, last: float) -> None:
    """The displayed end counted finite cells only, so the reader took the infinity as hidden."""
    ds = DataStruct(
        time=np.arange(1.0, 7.0),
        values=np.array([1, 2, 3, 4, last, nan])[:, None],
        labels=("y",),
        units=("",),
    )
    p = tmp_path / "inf.opj"
    p.write_bytes(opj_bytes([ds]))
    (book,) = read_origin_books(p)
    np.testing.assert_array_equal(book.values[:, 0], [1, 2, 3, 4, last, nan])
    assert "origin_worksheet_losses" not in book.metadata
