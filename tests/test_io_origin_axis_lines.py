"""Which axis lines Origin draws and the decimals of its tick labels, read from the axis records
(F-1260, F-1262). Synthetic records pin the bytes the specimens moved; the ``realdata`` anchors read
the Degree-of-impact project (``zihaonian_MCM``) and equal Origin's own ``showAxes`` read-back."""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_axis_lines import (
    axis_lines_of_records,
    tick_decimals_of_records,
)

SIDE = b"\xf7\xff"


def _records(
    shown: dict[int, int] | None = None, b37: dict[int, int] | None = None
) -> list[bytes]:
    """Twelve plain axis records: side records (2, 4, 8, 10) carry ``f7 ff``; ``shown`` sets byte 38
    of a record, ``b37`` its byte 37."""
    recs = []
    for i in range(12):
        r = bytearray(519)
        if i in (2, 4, 8, 10):
            r[15:17] = SIDE
        r[38] = (shown or {}).get(i, 0x40)
        r[37] = (b37 or {}).get(i, 0)
        recs.append(bytes(r))
    return recs


def test_a_boxed_layer_says_nothing() -> None:
    assert axis_lines_of_records(_records()) == {}


def test_a_left_only_layer_names_its_one_side() -> None:
    recs = _records({3: 0, 5: 0, 11: 0})  # bottom, top, right clear: mcm Graph1
    assert axis_lines_of_records(recs) == {"axis_sides": ["left"]}


def test_left_and_bottom_and_the_2026b_flag() -> None:
    assert axis_lines_of_records(_records({5: 0, 11: 0})) == {"axis_sides": ["bottom", "left"]}
    assert axis_lines_of_records(_records({3: 0x80, 5: 0, 9: 0x80, 11: 0})) == {
        "axis_sides": ["bottom", "left"]
    }


def test_a_layer_that_is_not_the_plain_shape_reads_nothing() -> None:
    assert axis_lines_of_records(_records({3: 0})[:11]) == {}
    recs = _records({3: 0})
    r = bytearray(recs[2])
    r[15:17] = b"\x01\x00"
    recs[2] = bytes(r)
    assert axis_lines_of_records(recs) == {}


def test_a_side_that_was_never_set_still_says_its_line() -> None:
    """``00 00`` = the side's labels were never set (F-1172); its axis record holds the flag all the
    same: 79 of 79 such layers of the corpus equal Origin's ``showAxes`` (F-1527)."""
    recs = _records({5: 0, 11: 0})
    for i in (4, 10):
        r = bytearray(recs[i])
        r[15:17] = b"\x00\x00"
        recs[i] = bytes(r)
    assert axis_lines_of_records(recs) == {"axis_sides": ["bottom", "left"]}


def test_decimals_are_read_only_once_the_edited_bit_is_set() -> None:
    assert tick_decimals_of_records(_records()) == {"tick_decimals": {"x": -1, "y": -1}}
    recs = _records({8: 0x42, 2: 0x40}, {8: 0x80})
    assert tick_decimals_of_records(recs) == {"tick_decimals": {"x": -1, "y": 2}}
    zero = _records({2: 0x40}, {2: 0x80})
    assert tick_decimals_of_records(zero) == {"tick_decimals": {"x": 0, "y": -1}}


def test_hidden_numbers_have_no_decimals() -> None:
    recs = _records({2: 0, 8: 0x42}, {8: 0x80})  # x: numbers hidden; y: 2 decimals
    assert tick_decimals_of_records(recs) == {"tick_decimals": {"y": 2}}


def test_a_number_format_or_label_type_is_not_a_decimal_count() -> None:
    percent = tick_decimals_of_records(_records({8: 0x43}, {8: 0x80 | 0x50}))  # percent bits
    labelled = tick_decimals_of_records(_records({8: 0x43}, {8: 0x82}))  # a column-label type
    assert percent == labelled == {"tick_decimals": {"x": -1}}


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_degree_pages_draw_the_sides_origin_reports(corpus_dir: Path) -> None:
    from test_io_origin_opju_x_free_plots import _import

    figs, _books = _import(corpus_dir, _DEGREE)
    got = {f["name"]: f.get("axis_sides") for f in figs}
    assert got["Graph1"] == ["left"]  # COM showAxes x 0, y 1
    assert got["Graph2"] == ["bottom", "left"]  # COM 1, 1
    # COM 3, 1, and Y's opposite line draws the right side (F-1531): Origin's picture is boxed
    assert got["Graph124"] is None
