"""A line plot with an area fill nothing draws says so (ledger F-1352).

Byte 28 bit 1 of the curve record is the fill-area flag (control specimen 0, ``LineFillArea``
specimens 1 to 8 and the next-plot ones 2). The between-two-plots fill (F-950) is drawn; any other
fill is not, and the page's fidelity names it.
"""

from __future__ import annotations

import struct

from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.curve_style_fill_between import fill_area_not_drawn
from quantized.io.origin_project.fidelity import assess_origin_figures


def _record(kind: int = 200, mode: int = 2, between: int = 0) -> bytes:
    rec = bytearray(519)
    rec[76], rec[28], rec[84] = kind, mode, between
    struct.pack_into("<I", rec, 194, 0x01DDD1BF)
    return bytes(rec)


def test_the_fill_area_flag_is_bit_one_of_byte_28() -> None:
    assert fill_area_not_drawn(_record(mode=2))
    assert fill_area_not_drawn(_record(kind=202, mode=3))  # with a vertical drop-line bit
    assert not fill_area_not_drawn(_record(mode=0))
    assert not fill_area_not_drawn(_record(mode=1))  # drop lines only
    assert not fill_area_not_drawn(_record(mode=4))  # horizontal drop lines only


def test_only_a_line_plot_carries_the_flag() -> None:
    assert not fill_area_not_drawn(_record(kind=203))  # a column's bytes mean other things
    assert not fill_area_not_drawn(_record(kind=203)[:200])


def test_a_between_fill_is_the_drawn_one_not_the_notice() -> None:
    out = style_fields(_record(mode=2, between=0x10))
    assert "fillBetween" in out and "lineFillNotDrawn" not in out


def test_the_other_fill_is_flagged_and_named_in_the_fidelity() -> None:
    out = style_fields(_record(mode=2))
    assert out.get("lineFillNotDrawn") is True and "fillBetween" not in out
    fig = {"name": "Figure", "layer": 1, "curves": [{"y": "B", "style": "line", **out}]}
    (page,), _ = assess_origin_figures([fig], container="opju")
    assert "line_fill_not_drawn" in page["fidelity"]["omissions"]
    plain = {"name": "G", "layer": 1, "curves": [{"y": "B", "style": "line"}]}
    (page2,), _ = assess_origin_figures([plain], container="opju")
    assert "line_fill_not_drawn" not in page2["fidelity"]["omissions"]
