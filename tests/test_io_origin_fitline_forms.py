"""The layer-record forms of a fit page that F-990 left unread (F-993).

Synthetic records, one per token form, built from the byte shapes the 28 unopened ``FitLine``
layers of the corpus carry (Origin 2026b's ``layer.x/y.from / to / inc`` of each is the proof,
``fitline_oracle.py``): a length-headed block with a compact first value, a block whose last byte
leads the run-length step, a block with a small trailing int, the same block opening the Y span,
the run-of-4 marker ``c1``, a run-length or tagged step with its trailing byte, and Y spans of raw
doubles that open with a tag-range byte. Each is refused where it has no single reading.
"""

from __future__ import annotations

import struct

import pytest

from quantized.io.origin_project.opju_axis_real_form import _parse_real_record
from quantized.io.origin_project.opju_axis_tokens import _real_rle, _real_rle_trailer
from quantized.io.origin_project.opju_axis_x_block import x_block, y_block

_HEAD = b"\x03\x00\x00\x1f"
_GEO = bytes.fromhex("cdc1cc172c7d40")  # the layer-geometry double, itself a run-of-4 token
_TAIL = bytes.fromhex("9ac1992c7975c0010000101000")  # end geometry, then the style marker


def _d(*values: float) -> bytes:
    return b"".join(struct.pack("<d", v) for v in values)


def _low0(v: float) -> tuple[float, bytes]:
    """``v`` with its low byte cleared, and the 7 bytes that spell it."""
    raw = struct.pack("<d", v)
    return struct.unpack("<d", b"\x00" + raw[1:])[0], raw[1:]


def _rec(x: bytes, y: bytes, sep: bytes = b"\x81\x05\x08\x00\x00\x01", y_sep: bytes = b"") -> bytes:
    """Layer anchor, X span, separator, geometry, X-scale flag (linear), Y span, end separator."""
    return _HEAD + x + sep + _GEO + b"\x01\x00\x00" + y + (y_sep or sep) + _TAIL


def _one(q: int) -> list[tuple[float, ...]]:
    return [(5.0,)]


# ---- the value tokens ----------------------------------------------------------------------


def test_the_run_of_four_marker_is_a_value_only_where_asked_for() -> None:
    tok = bytes.fromhex("cdc1cc034c5840")  # 97.2: cd, 4 x cc, context 03, 3 literal bytes
    assert _real_rle(tok, 0, len(tok)) is None
    assert _real_rle(tok, 0, len(tok), run4=True) == (97.2, 7)


def test_a_run_length_step_may_carry_one_trailing_small_int() -> None:
    tok = bytes.fromhex("9ac29903c93f") + b"\x04"  # 0.2 and its trailer
    assert _real_rle_trailer(tok, 0, len(tok)) == (0.2, 7)
    assert _real_rle_trailer(tok[:-1] + b"\x40", 0, len(tok)) is None  # not a small int
    assert _real_rle_trailer(tok[:-1], 0, len(tok) - 1) is None  # no trailer at all


# ---- the block, X and Y ----------------------------------------------------------------------


def test_a_block_may_spell_its_first_value_without_the_zero_low_byte() -> None:
    lo, seven = _low0(-1.9918768)
    b = b"\x8a\x0f" + seven + _d(34.8949168) + b"\x83\x02\x14\x40"
    assert x_block(b, 0, len(b), _one) == (lo, 34.8949168, 5.0, len(b))


def test_the_last_byte_of_a_block_may_lead_the_run_length_step() -> None:
    b = b"\x89\x11" + _d(0.077152, 0.411348) + b"\x9a\xc2\x99\x02\xc9\x3f"

    def fills(q: int) -> list[tuple[float, ...]]:
        return [(0.2,)] if q == 18 else []  # the step starts AT the lead byte (offset 2 + 16)

    assert x_block(b, 0, len(b), fills) == (0.077152, 0.411348, 0.2, len(b))


def test_a_block_of_three_may_hold_a_compact_first_value_and_a_trailing_int() -> None:
    lo, seven = _low0(-2.2912340246650597e-08)
    b = b"\x80\x18" + seven + _d(0.00023544049917, 0.00005) + b"\x04"
    assert y_block(b, 0, len(b), _one) == (lo, 0.00023544049917, 0.00005, len(b))
    assert y_block(b[:-1] + b"\x40", 0, len(b), _one) is None  # the tail is not a small int


def test_a_length_with_two_readings_is_settled_by_plausible_values_or_refused() -> None:
    """24 bytes read as 3 doubles, or 7 + 8 + 8 + a tail: only the second is made of values a
    range can hold here, and a block that fits both is not guessed."""
    _lo, seven = _low0(-0.5)
    b = b"\x80\x18" + seven + _d(0.25, 0.125) + b"\x02"
    assert y_block(b, 0, len(b), _one) is not None
    both = b"\x80\x18" + _d(1.0, 2.0, 3.0)
    assert y_block(both, 0, len(both), _one) == (1.0, 2.0, 3.0, len(both))


# ---- the whole record ------------------------------------------------------------------------


def _check(got: tuple[object, ...] | None, want: tuple[float, ...]) -> None:
    assert got is not None
    assert tuple(got[:4]) == want[:4]
    assert (got[6], got[7]) == want[4:]


def test_raw_double_spans_with_a_tag_range_literal_in_the_y_span() -> None:
    """``89 10`` X and a Y span whose upper end is ``89 41 60 e5 ...`` (1.47725): the older fill
    read the X block as a flag and raw tokens, so the Y span's literal was refused."""
    y = _d(0.09093) + _d(1.47725) + bytes.fromhex("9ac29902c93f")
    assert struct.pack("<d", 1.47725)[0] == 0x89
    rec = _rec(b"\x89\x10" + _d(2.9247308, 47.6670792) + b"\x83\x02\x14\x40", y)
    _check(
        _parse_real_record(rec, 4, len(rec)), (2.9247308, 47.6670792, 0.09093, 1.47725, 5.0, 0.2)
    )


def test_a_compact_first_value_and_a_tagged_step_with_its_trailer() -> None:
    lo, seven = _low0(-1.9918768)
    y = _d(-0.8298452738439609, 30.30482) + b"\x83\x03\x14\x40\x04"
    rec = _rec(
        b"\x8a\x0f" + seven + _d(34.8949168) + b"\x83\x03\x14\x40\x02",
        y,
        y_sep=b"\x80\x05\x08\x00\x00\x01",
    )
    _check(
        _parse_real_record(rec, 4, len(rec)),
        (lo, 34.8949168, -0.8298452738439609, 30.30482, 5.0, 5.0),
    )


def test_a_y_span_that_is_a_block_opens_after_an_x_block() -> None:
    xlo, xseven = _low0(0.5)
    ylo, yseven = _low0(0.09619)
    ys = b"\x80\x0f" + yseven + _d(2.6234737628498648) + b"\x83\x02\xe0\x3f"
    rec = _rec(b"\x89\x10" + _d(2.4503664, 35.7759136) + b"\x83\x02\x14\x40", ys)
    got = _parse_real_record(rec, 4, len(rec))
    _check(got, (2.4503664, 35.7759136, ylo, 2.6234737628498648, 5.0, 0.5))
    assert xlo == 0.5 and xseven  # (the compact helper's own check)


def test_a_block_of_three_with_a_trailing_int_and_a_y_block_of_three() -> None:
    ylo, yseven = _low0(-2.2912340246650597e-08)
    x = b"\x89\x19" + _d(44.70329008, 45.02617492, 0.03) + b"\x02"
    y = b"\x80\x18" + yseven + _d(0.00023544049917, 0.00005) + b"\x04"
    sep = b"\x80\x0d\x05\x00\x00\x01"
    rec = _rec(x, y, sep=sep, y_sep=b"\x80\x35\x08\x00\x00\x01")
    _check(
        _parse_real_record(rec, 4, len(rec)),
        (44.70329008, 45.02617492, ylo, 0.00023544049917, 0.03, 0.00005),
    )


def test_the_run_of_four_marker_opens_the_x_span_after_a_flag() -> None:
    x = (
        b"\x89\x01"
        + bytes.fromhex("cdc2cc031cc0")  # -7.2
        + bytes.fromhex("cdc1cc034c5840")  # 97.2
        + b"\x83\x03\x24\x40\x02"  # step 10.0 and its trailer
    )
    y = _d(0.05007, 1.159981389554927) + bytes.fromhex("9ac29903c93f") + b"\x04"
    rec = _rec(x, y, sep=b"\x80\x05\x0a\x00\x00\x01", y_sep=b"\x80\x05\x08\x00\x00\x01")
    _check(
        _parse_real_record(rec, 4, len(rec)), (-7.2, 97.2, 0.05007, 1.159981389554927, 10.0, 0.2)
    )


def test_a_record_with_no_single_reading_stays_closed() -> None:
    x = b"\x89\x10" + _d(2.0, 2.0) + b"\x83\x02\x14\x40"  # from == to
    rec = _rec(x, _d(0.0625, 1.5) + b"\x83\x02\xe0\x3f")
    assert _parse_real_record(rec, 4, len(rec)) is None
    rec = _rec(b"\x89\x10" + _d(1.0, 3.0) + b"\x83\x02\x14\x40", _d(0.5) + b"\x83\x02\xe0\x3f")
    assert _parse_real_record(rec, 4, len(rec)) is None  # a Y span of one value


@pytest.mark.parametrize("tag", [0x88, 0x8B, 0x90])
def test_only_the_observed_block_tags_open_a_block(tag: int) -> None:
    b = bytes([tag, 0x10]) + _d(1.0, 2.0) + b"\x83\x02\x14\x40"
    assert x_block(b, 0, len(b), _one) is None and y_block(b, 0, len(b), _one) is None
