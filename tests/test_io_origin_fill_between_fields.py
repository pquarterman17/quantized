"""A line filled between itself and another plot: the decode, shape by shape (ledger F-950).

The record bytes and the offset object are the ones the controlled specimens of
``tools/plot_corpus/fill_between_w35.py`` showed (colours at 194 / 222, mode at 28 and 84, the
transparency at 286 or, following the line, 156; the offset 42 bytes into the run of
``opju_fill_offset``). These tests lock that reading on built bytes; the corpus anchor is
``test_io_origin_fill_between_open.py``.
"""

from __future__ import annotations

import struct

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, style_fields
from quantized.io.origin_project.curve_style_fill_between import (
    fill_between_fields,
    is_fill_between,
)
from quantized.io.origin_project.opju_fill_offset import apply_fill_offset, fill_offset

MARK = bytes.fromhex("41000000fcfffffffcffffffe2e2e201d00700009a99993e")


def record(
    *, kind: int = 200, mode: int = 2, between: int = 0x10, above: int = 2, below: int = 1,
    own: bool = False, own_tr: int = 0, line_tr: int = 0,
) -> bytes:
    rec = bytearray(519)
    rec[76], rec[28], rec[84] = kind, mode, between
    struct.pack_into("<I", rec, 194, above)
    struct.pack_into("<I", rec, 222, below)
    rec[173] = 2 if own else 0
    rec[286], rec[156] = own_tr, line_tr
    return bytes(rec)


def pack(data: bytes) -> bytes:
    """``80 <clen> <literal tokens>``: an object ``rle_expand`` reads back exactly."""
    chunks = [data[i : i + 100] for i in range(0, len(data), 100)]
    toks = b"".join(bytes((len(c),)) + c for c in chunks)
    assert len(toks) < 128
    return bytes((0x80, len(toks))) + toks


def offset_object(value: int) -> bytes:
    """The run Origin writes after a plot whose offset is not 0: the marker at byte 12, the offset
    42 bytes into it (the specimens' object is 302 bytes, ``heatbudget``'s 236)."""
    obj = bytearray(bytes(12) + MARK + bytes(60))
    obj[12 + 42] = value
    return bytes(obj)


def test_two_explicit_colours_opacity_and_mode() -> None:
    out = fill_between_fields(record(above=2, below=1), ORIGIN_PALETTE)
    assert out == {"fillBetween": {"above": "#00FF00", "below": "#FF0000", "alpha": 1.0}}


def test_own_transparency_is_read_only_when_flagged_else_the_lines() -> None:
    own = fill_between_fields(record(own=True, own_tr=128, line_tr=0), ORIGIN_PALETTE)
    assert own["fillBetween"]["alpha"] == 0.5
    follow = fill_between_fields(record(own=False, own_tr=0, line_tr=217), ORIGIN_PALETTE)
    assert follow["fillBetween"]["alpha"] == 0.15  # 85 % transparent line (fig01 style)


def test_direct_colours_decode_like_every_colour_dword() -> None:
    direct = 0x01B27200  # 0xBBGGRR -> #0072B2
    out = fill_between_fields(record(above=direct, below=direct), ORIGIN_PALETTE)
    assert out["fillBetween"]["above"] == "#0072B2"


def test_nothing_is_claimed_without_the_mode_or_with_an_unreadable_colour() -> None:
    assert not is_fill_between(record(between=0))  # another fill-area mode: byte 84 stays 0
    assert not is_fill_between(record(mode=0))
    assert not is_fill_between(record(kind=203))  # a column's 194 is its fill (F-650), not this
    assert fill_between_fields(record(above=0xFFFFFFF7), ORIGIN_PALETTE) == {}  # automatic
    assert fill_between_fields(record(below=0xFFFFFFFC), ORIGIN_PALETTE) == {}  # none
    assert fill_between_fields(bytes(100), ORIGIN_PALETTE) == {}


def test_style_fields_carries_it_and_a_plain_line_does_not() -> None:
    assert "fillBetween" in style_fields(record())
    assert "fillBetween" not in style_fields(record(between=0, mode=0))


def test_offset_object_after_the_record() -> None:
    b = b"\x00" * 7 + pack(offset_object(4)) + b"\x00" * 5
    assert fill_offset(b, 0, len(b)) == 4
    assert fill_offset(b"\x00" * 40, 0, 40) == 0  # no object: the next plot


def test_two_offset_objects_or_a_cut_one_fail_closed() -> None:
    twice = pack(offset_object(1)) + pack(offset_object(2))
    assert fill_offset(twice, 0, len(twice)) is None
    cut = bytes(8) + b"\xff\xff\xff\x40" + MARK  # the run ends before its offset byte
    assert fill_offset(pack(cut), 0, len(pack(cut))) is None
    curve: dict[str, object] = {"fillBetween": {"above": "#000000"}}
    apply_fill_offset(curve, twice, 0, len(twice))
    assert "fillBetween" not in curve


def test_apply_sets_the_offset() -> None:
    b = pack(offset_object(2))
    curve: dict[str, object] = {"fillBetween": {"above": "#000000", "below": "#000000", "alpha": 1}}
    apply_fill_offset(curve, b, 0, len(b))
    assert curve["fillBetween"]["offset"] == 2  # type: ignore[index]
