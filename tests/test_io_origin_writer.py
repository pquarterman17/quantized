"""Round-trip tests for the native ``.opj`` writer (plan items 24 + 30).

quantized → ``opj_bytes`` → our own reader must reproduce data, names,
units, and designations exactly. Opening the output in real Origin is the
manual trial-window check (plan item 31); these tests pin the container
structure the reader (and the RE docs) define.
"""

from __future__ import annotations

import struct

import numpy as np
import pytest

from quantized.datastruct import DataStruct
from quantized.io.origin_project import read_origin_books, read_origin_project
from quantized.io.origin_project.writer import opj_bytes, write_opj


def _ds(**over):
    base = dict(
        time=np.array([1.0, 2.0, 3.0, 4.0]),
        values=np.column_stack([[10.0, 20.0, 30.0, 40.0], [0.1, 0.2, np.nan, 0.4]]),
        labels=("Moment", "Error"),
        units=("emu", "emu"),
        metadata={
            "origin_book": "Loop1",
            "origin_book_long": "30 nm sample",
            "x_column_long": "Field",
            "x_unit": "Oe",
        },
    )
    base.update(over)
    return DataStruct(**base)


def test_roundtrip_single_book(tmp_path) -> None:
    p = tmp_path / "out.opj"
    write_opj([_ds()], p)
    ds = read_origin_project(p)
    assert list(ds.time) == [1.0, 2.0, 3.0, 4.0]
    assert list(ds.values[:, 0]) == [10.0, 20.0, 30.0, 40.0]
    assert np.isnan(ds.values[2, 1]) and ds.values[3, 1] == 0.4  # NaN → sentinel → NaN
    assert ds.labels == ("Moment", "Error")
    assert ds.units == ("emu", "emu")
    assert ds.metadata["x_column_long"] == "Field"
    assert ds.metadata["x_unit"] == "Oe"
    assert ds.metadata["column_designations"]["A"] == "X"
    assert ds.metadata["origin_book"] == "Loop1"
    assert ds.metadata["origin_books"][0]["long_name"] == "30 nm sample"


def test_roundtrip_multi_book(tmp_path) -> None:
    b2 = _ds(
        time=np.array([5.0, 6.0]),
        values=np.array([[1.5], [2.5]]),
        labels=("I",),
        units=("arb. units",),
        metadata={"origin_book": "Scan2", "x_column_long": "2Theta", "x_unit": "degrees"},
    )
    p = tmp_path / "two.opj"
    write_opj([_ds(), b2], p)
    books = {b.metadata["origin_book"]: b for b in read_origin_books(p)}
    assert set(books) == {"Loop1", "Scan2"}
    assert books["Scan2"].labels == ("I",)
    assert books["Scan2"].units == ("arb. units",)
    assert list(books["Scan2"].time) == [5.0, 6.0]


def test_book_name_sanitization_and_collisions(tmp_path) -> None:
    a = _ds(metadata={"origin_book": "My data!"})
    b = _ds(metadata={"origin_book": "My data!"})
    p = tmp_path / "col.opj"
    write_opj([a, b], p)
    names = [x.metadata["origin_book"] for x in read_origin_books(p)]
    assert len(set(names)) == 2  # unique short names despite the collision


def test_value_only_dataset_roundtrips(tmp_path) -> None:
    ds = DataStruct(
        time=np.array([0.0, 1.0]),
        values=np.empty((2, 0)),
        labels=(),
        units=(),
        metadata={},
    )
    p = tmp_path / "xonly.opj"
    write_opj([ds], p)
    back = read_origin_project(p)
    assert list(back.time) == [0.0, 1.0]
    assert back.values.shape == (2, 0)


def test_writer_rejects_empty_and_letters_wide_books(tmp_path) -> None:
    with pytest.raises(ValueError):
        opj_bytes([])
    # A >26-column book letters past Z (bijective base-26, matching the
    # readers) — the old A..Z-only table made the writer reject books the
    # read path handles fine (2026-07-06 genericity audit).
    wide = DataStruct(
        time=np.arange(4, dtype=float),
        values=np.arange(4 * 27, dtype=float).reshape(4, 27),
        labels=tuple(f"c{i}" for i in range(27)),
        units=tuple("" for _ in range(27)),
        metadata={"origin_book": "Wide"},
    )
    blob = opj_bytes([wide])
    assert b"Wide_AA\x00" in blob and b"Wide_AB\x00" in blob
    p = tmp_path / "wide.opj"
    p.write_bytes(blob)
    back = read_origin_project(p)
    assert back.values.shape == (4, 27)
    assert list(back.metadata["origin_column_names"])[-2:] == ["AA", "AB"]
    assert list(back.values[:, 26]) == list(wide.values[:, 26])


def test_column_headers_state_the_real_row_range(tmp_path) -> None:
    """Each written dataset header carries allocated rows @0x19, first used
    row @0x1D and the used-row end @0x21 (one past the last value). @0x21
    used to stay at a template constant (161) for every column."""
    from quantized.io.origin_project.container import walk_blocks
    from quantized.io.origin_project.opj_datasets import parse_dataset_header

    t = np.arange(300, dtype=float)
    tail_blank = np.where(t < 250, t * 2.0, np.nan)  # last 50 rows empty
    ds = DataStruct(
        time=t,
        values=np.column_stack([tail_blank, np.full(300, np.nan)]),
        labels=("y", "empty"),
        units=("", ""),
        metadata={"origin_book": "Rows"},
    )
    blob = opj_bytes([ds])
    headers = {
        h.name: (h.total_rows, h.first_row, h.used_rows)
        for size, payload in walk_blocks(blob)
        if size and (h := parse_dataset_header(payload)) is not None
    }
    assert headers == {"Rows_A": (300, 0, 300), "Rows_B": (300, 0, 250), "Rows_C": (300, 0, 0)}

    p = tmp_path / "rows.opj"
    p.write_bytes(blob)
    back = read_origin_project(p)
    np.testing.assert_array_equal(back.time, t)  # 300 rows, well past the old 161
    np.testing.assert_array_equal(back.values[:, 0], tail_blank)
    assert np.isnan(back.values[:, 1]).all()


def test_grouped_books_are_the_sheets_of_one_workbook(tmp_path) -> None:
    """Re-audit #5: two sheets of one Library workbook write as ONE Origin
    book with two sheets (datasets ``Book1_A`` / ``Book1_A@2``, sheet ids
    1 and 2 in the sub-headers), not two books named Book1 / Book12."""
    s1 = _ds(metadata={"origin_book": "Book1", "origin_book_long": "Sample"})
    s2 = _ds(
        time=np.array([7.0, 8.0]),
        values=np.array([[1.0, 0.5], [2.0, 0.5]]),
        metadata={"origin_book": "Book1@2", "origin_book_long": "Sample (sheet 2)"},
    )
    lone = _ds(metadata={"origin_book": "Book1"})
    p = tmp_path / "grouped.opj"
    p.write_bytes(opj_bytes([s1, s2, lone], ["wb1", "wb1", ""]))
    books = {b.metadata["origin_book"]: b for b in read_origin_books(p)}
    # The ungrouped "Book1" is the second workbook of that name: Origin's
    # next name is Book2 (counting on), never Book12.
    assert set(books) == {"Book1", "Book1@2", "Book2"}
    assert books["Book1"].metadata["origin_book_long"] == "Sample"
    # the file's second sheet is named Sheet2, and the reader now says so (F-1523)
    assert books["Book1@2"].metadata["origin_book_long"] == "Sample (Sheet2)"
    assert books["Book1@2"].time.tolist() == [7.0, 8.0]
    assert books["Book1@2"].labels == ("Moment", "Error")
    raw = p.read_bytes()
    assert raw.count(b"PdSheet1\x00") == 2 and raw.count(b"PdSheet2\x00") == 1


def test_an_origin_sheet_name_is_written_back_where_it_fits(tmp_path) -> None:
    def sheet(book: str, name: str):
        return _ds(metadata={"origin_book": book, "origin_sheet_name": name})

    p = tmp_path / "named.opj"
    # too long for the header's field, and two sheets that would share a tab
    given = ["Cooling", "x" * 25, "Sheet2", "cooling"]
    sheets = [sheet("Book1" if k == 0 else f"Book1@{k + 1}", n) for k, n in enumerate(given)]
    p.write_bytes(opj_bytes(sheets, ["wb"] * len(sheets)))
    books = {b.metadata["origin_book"]: b.metadata for b in read_origin_books(p)}
    assert [books[k]["origin_sheet_name"] for k in ("Book1", "Book1@2", "Book1@3", "Book1@4")] == [
        "Sheet1",
        "Sheet3",
        "Sheet2",
        "Sheet4",
    ]
    pair = [sheet("Book1", "Cooling"), sheet("Book1@2", "Warming up")]
    p.write_bytes(opj_bytes(pair, ["w", "w"]))
    books = {b.metadata["origin_book"]: b.metadata for b in read_origin_books(p)}
    assert books["Book1"]["origin_sheet_name"] == "Cooling"
    assert books["Book1@2"]["origin_book_long"].endswith("(Warming up)")


def test_a_lone_sheet_pseudo_book_is_named_after_its_base_book(tmp_path) -> None:
    p = tmp_path / "lone.opj"
    sheets = [_ds(metadata={"origin_book": "Book1@2"}), _ds(metadata={"origin_book": "Book1@3"})]
    write_opj(sheets, p)
    assert [b.metadata["origin_book"] for b in read_origin_books(p)] == ["Book1", "Book2"]


def test_window_title_is_nul_terminated_before_the_storage_marker() -> None:
    """Plan item 9 (Origin 2026b COM readback, 2026-11-16): without a NUL
    before ``@${[0|]}`` Origin titled the book ``"My Title@${[0|]}"``."""
    from quantized.io.origin_project.writer_blocks import window_header

    head = window_header("Bk", "My Title")
    assert head[195:] == b"My Title\x00@${[0|]}\x00"


def test_the_window_record_states_every_row_so_origin_shows_them_all() -> None:
    """Origin shows the rows the column's WINDOW record names, not the dataset
    header's (ledger F-1530). The template's 161 used to stay there: Origin
    2026b showed 161 rows of a 500-row export."""
    from quantized.io.origin_project.container import walk_blocks

    t = np.arange(500, dtype=float)
    y = np.where(t < 480, t * 2, np.nan)
    raw = opj_bytes([DataStruct(time=t, values=y[:, None], labels=("y",), units=("",))])
    records = [p for size, p in walk_blocks(raw) if size == 519 and p[:1] == b"\x10"]
    assert [struct.unpack_from("<II", p, 7) for p in records] == [(0, 500), (0, 480)]
