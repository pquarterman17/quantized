"""The second mask form and the masked-cell sidecar (``opju_row_masks``, ledger F-550, F-551).

Synthetic blocks lock the decoded form and its fail-closed branches; the realdata
half checks the public corpus at run time (no corpus bytes, values or paths
committed).
"""

from __future__ import annotations

import numpy as np
import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.datastruct import DataStruct
from quantized.io.origin_project import opju_row_masks as rm
from quantized.io.origin_project import read_origin_books
from test_io_origin_row_masks import _rle

TAIL = bytes((0x0A, 0))  # the bytes that open the next header


def _stream5(rows: int, masked: list[int], lead: bytes = bytes(5), pad: bytes = bytes(28)) -> bytes:
    body = bytearray(rows + 4)
    for r in masked:
        body[r] = 1
    return _rle(lead + b"\x3b\x02" + pad + bytes(body))


def _block5(stream: bytes, tail: bytes = TAIL) -> bytes:
    return bytes([len(stream) + 6, 0x05]) + b"\x80\x48\x45\xb1\x4a" + stream + tail


def test_second_form_decodes_its_flagged_rows() -> None:
    b = b"xx" + _block5(_stream5(30, [0, 1, 2, 3, 4]))
    assert rm.mask_rows(b, 2, 30) == [0, 1, 2, 3, 4]


@pytest.mark.parametrize(
    "stream, rows, tail",
    [
        (
            _stream5(30, [0], lead=b"\x00\x00\x00\x00\x01"),
            30,
            TAIL,
        ),  # a non-zero byte before the u16
        (_stream5(30, [0], pad=b"\x01" + bytes(27)), 30, TAIL),  # a non-zero pad byte
        (_stream5(30, [0]), 31, TAIL),  # length is not rows + 4
        (_stream5(30, []), 30, TAIL),  # no flagged row
        (_stream5(30, [0]), 30, b"\x00\x00"),  # not followed by the next header's 0a 00
    ],
)
def test_second_form_unproven_variants_are_not_masks(stream: bytes, rows: int, tail: bytes) -> None:
    assert rm.mask_rows(b"xx" + _block5(stream, tail), 2, rows) is None


def test_the_first_form_is_unchanged() -> None:
    from test_io_origin_row_masks import _block, _stream

    assert rm.mask_rows(b"xx" + _block(_stream(309, [0, 60])), 2, 309) == [0, 60]
    # the first form does not need the trailing 0a 00 (it never did)
    assert rm.mask_rows(b"xx" + _block(_stream(309, [0])) + b"\x00\x00", 2, 309) == [0]


def _book() -> DataStruct:
    return DataStruct(
        time=np.arange(6.0),
        values=np.array(
            [
                [10.0, 20.0, 1.0],
                [11.0, 21.0, 2.0],
                [12.0, np.nan, 3.0],
                [13.0, 23.0, 4.0],
                [14.0, 24.0, 5.0],
                [15.0, 25.0, 6.0],
            ]
        ),
        labels=("b", "c", "d"),
        units=("", "", ""),
        metadata={
            "origin_book": "Book1",
            "x_column_name": "A",
            "origin_column_names": ["B", "C", "D"],
        },
    )


def test_masked_cells_hold_the_stored_value_and_are_trimmed() -> None:
    cells = rm.masked_cells(_book(), {"B": [0, 1], "C": [2, 3], "D": [5], "A": [0], "Z": [0]})
    assert cells == {
        "B": [10.0, 11.0],
        "C": ["", "", "", 23.0],  # the blank cell C[2] is not recorded: nothing to draw
        "D": ["", "", "", "", "", 6.0],
    }  # the X column (A) and a column the book lacks are left out


def test_masked_cells_refuse_a_book_whose_names_do_not_line_up() -> None:
    b = _book()
    odd = DataStruct(
        time=b.time,
        values=b.values,
        labels=b.labels,
        units=b.units,
        metadata={**b.metadata, "origin_column_names": ["B"]},
    )
    assert rm.masked_cells(odd, {"B": [0]}) == {}
    twice = DataStruct(
        time=b.time,
        values=b.values,
        labels=b.labels,
        units=b.units,
        metadata={**b.metadata, "origin_column_names": ["B", "B", "D"]},
    )
    assert "B" not in rm.masked_cells(twice, {"B": [0]})


def test_a_partial_mask_stamps_cells_and_no_exclusion(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(rm, "dataset_masks", lambda raw: {"Book1_B": [0, 1], "Book1_C": [0]})
    out = rm.mark_row_masks([_book()], b"")[0]
    assert out.metadata[rm.MASKED_ROWS_KEY] == {"B": [0, 1], "C": [0]}
    assert out.metadata[rm.MASKED_CELLS_KEY]["B"] == [10.0, 11.0]
    assert rm.EXCLUDED_ROWS_KEY not in out.metadata  # B-38: a partial row is never excluded
    assert out.values is _book().values or np.array_equal(
        out.values, _book().values, equal_nan=True
    )  # data untouched


@pytest.mark.realdata
def test_realdata_the_second_form_matches_origins_masked_points() -> None:
    """Mott_Schottky Graph2: Origin's own point read-back (COM) gives a first Y of
    "--" (missing) on columns D, F, H and J and a value on L, with the first X at
    the first of five masked rows. The decoder finds exactly those."""
    root = origin_corpus_dir() / "public"
    hits = sorted(root.rglob("Mott_Schottky.opju")) if root.is_dir() else []
    hits = [p for p in hits if has_project(p)]
    if not hits:
        pytest.skip("public Origin corpus (Mott_Schottky) not present")
    book = next(b for b in read_origin_books(hits[0]) if b.metadata.get("origin_book") == "Book1")
    masked = book.metadata[rm.MASKED_ROWS_KEY]
    assert masked == {c: [0, 1, 2, 3, 4] for c in "DFHJ"}
    cells = book.metadata[rm.MASKED_CELLS_KEY]
    names = [str(c) for c in book.metadata["origin_column_names"]]
    for col, rows in masked.items():
        k = names.index(col)
        assert cells[col] == [float(book.values[r][k]) for r in rows]
