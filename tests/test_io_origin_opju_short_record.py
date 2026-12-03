"""The 515-byte curve record of an older Origin build in ``.opju`` (ledger F-520).

A current build's curve token expands to a 519-byte record; a build of 2019 and before ends the
stream at offset 515 with ``?? 02|03 01`` and the DataPlot body (``58 80 09 98``). The reader
used to return nothing for it, so such a curve had no plot type, colour or width.
"""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.curve_style_color import opju_style_record, style_fields
from quantized.io.origin_project.opju_short_record import (
    SHORT_RECORD_LEN,
    ShortRecord,
    short_record_ends,
)

_BODY = bytes([0x58, 0x80, 0x09, 0x98, 0x03, 0x40, 0xB3])


def _stream(total: int, trailer: bytes) -> bytes:
    """A sparse stream that fills ``total`` bytes of the record, then ``trailer`` and the body."""
    chunks = [
        bytes([0x80, 0x03, 0x07, 0x00, 0x21]),  # skip 3, id u16 @4 and byte @6
        bytes([0xBF, 0x00]),  # skip 66 -> offset 73
        bytes([0x80, 0x01, 0xCB]),  # skip 3: plot type 203 (column) @76
    ]
    reached = 77  # record offset after the second chunk (the plot type at 76)
    pad = total - reached
    while pad > 0:
        step = min(pad, 0x3F + 3)
        assert step >= 3
        chunks.append(bytes([0x80 + step - 3, 0x00]))
        pad -= step
    return b"".join(chunks) + trailer + _BODY


def test_a_stream_ending_at_515_with_its_trailer_is_a_record() -> None:
    rec = opju_style_record(_stream(SHORT_RECORD_LEN, bytes([0xE9, 0x02, 0x01])), 0)
    assert rec is not None
    assert rec[76] == 203  # the plot type of a column
    assert struct.unpack_from("<H", rec, 4)[0] == 7


@pytest.mark.parametrize("lead", [0xC6, 0xE0, 0xE9, 0xF6])
@pytest.mark.parametrize("kind", [2, 3])
def test_the_trailer_byte_that_varies_per_file_is_not_a_condition(lead: int, kind: int) -> None:
    assert opju_style_record(_stream(515, bytes([lead, kind, 1])), 0) is not None


@pytest.mark.parametrize(
    "trailer",
    [bytes([0xE9, 4, 1]), bytes([0xE9, 2, 0]), bytes([0xE9, 2, 2]), bytes(3)],
)
def test_any_other_ending_is_still_unreadable(trailer: bytes) -> None:
    assert opju_style_record(_stream(515, trailer), 0) is None


@pytest.mark.parametrize("total", [511, 514, 516, 518])
def test_a_stream_that_stops_at_another_offset_is_unreadable(total: int) -> None:
    """Only 515 is a record length (the 519 one completes on its own): never a guess in between."""
    assert opju_style_record(_stream(total, bytes([0xE9, 0x02, 0x01])), 0) is None


def test_the_body_must_follow_the_trailer() -> None:
    stream = _stream(515, bytes([0xE9, 0x02, 0x01]))
    assert opju_style_record(stream[: -len(_BODY)] + b"\x58\x80\x09\x99\x03\x40\xb3", 0) is None
    assert not short_record_ends(b"\x00", 0, 515)  # a stream too short to hold a trailer


def test_a_519_stream_is_read_exactly_as_before() -> None:
    rec = opju_style_record(_stream(519, b""), 0)
    assert rec is not None and rec[76] == 203
    assert style_fields(rec).get("style") is None  # a plot type that is not a line / scatter


def _record(kind: int, plot: int, short: bool) -> bytes:
    """A 519-byte record: symbol shape 2 (circle) of 6 pt, symbol colour 0 (black) with the
    restyled-symbol terminator, an explicit line colour (red)."""
    buf = bytearray(519)
    buf[23], buf[76] = kind, plot
    struct.pack_into("<H", buf, 21, 250)
    struct.pack_into("<H", buf, 25, 3000)
    struct.pack_into("<I", buf, 302, 0xFFFFFFF7)  # the fill: auto
    struct.pack_into("<I", buf, 306, 0)  # symbol colour: palette 0
    buf[310] = 0x28  # not the default 0xff: a restyled symbol
    struct.pack_into("<I", buf, 362, 0x010000EF)  # line colour #EF0000
    return ShortRecord(buf) if short else bytes(buf)


def test_a_restyled_symbol_colour_is_not_read_from_a_short_record() -> None:
    """The 3 such plots with a read-back read black where Origin shows the line's red."""
    assert style_fields(_record(2, 202, short=False)).get("color") == "#000000"
    assert "color" not in style_fields(_record(2, 202, short=True))


def test_a_scatter_of_a_short_record_has_no_decoded_symbol() -> None:
    out = style_fields(_record(2, 201, short=True))
    assert out["style"] == "scatter" and "symbol" not in out and "symbolSize" not in out
    plain = style_fields(_record(2, 201, short=False))
    assert plain["symbol"] == "circle" and plain["symbolSize"] == 6.0


def test_a_line_symbol_plot_of_a_short_record_keeps_its_symbol_and_width() -> None:
    out = style_fields(_record(2, 202, short=True))
    assert out["style"] == "line_symbol" and out["symbol"] == "circle"
    assert out["symbolSize"] == 6.0 and out["lineWidth"] == 0.5


def _skip_then_rle_stream(*, broken: bool) -> bytes:
    """``80 c0 cb``: a skip of 3 then an RLE code (three ``cb``), so offsets 76-78 hold the plot
    type. The strict grammar reads ``c0`` as a literal length of 192 and loses the stream."""
    chunks = [bytes([0x80, 0x03, 0x07, 0x00, 0x21]), bytes([0xBF, 0x00]), bytes([0x80, 0xC0, 0xCB])]
    chunks += [bytes([0xBF, 0x00])] * 6 + [bytes([0xA9, 0x00])]  # 79 + 396 + 44 = 519
    return b"".join(chunks) + (bytes(1) if broken else b"") + _BODY


def test_a_skip_tag_followed_by_an_rle_code_is_read_when_the_grammar_fails() -> None:
    rec = opju_style_record(_skip_then_rle_stream(broken=False), 0)
    assert rec is not None and rec[76] == 203 and rec[77] == 203 and rec[78] == 203
    assert isinstance(
        rec, ShortRecord
    )  # marked unproven: its colour and scatter symbol are withheld


def test_the_variant_is_not_tried_where_the_grammar_succeeds() -> None:
    """``80 c0 <192 bytes>`` is a legitimate literal of 192 bytes when the stream then completes."""
    stream = bytes([0x80, 0x03, 0x07, 0x00, 0x21, 0x88, 0xC0]) + bytes(range(1, 193))
    stream += bytes([0xBF, 0x00]) * 3 + bytes([0xB8, 0x00])  # 7 + 11 + 192 = 210; + 198 + 59 = 467
    stream += bytes([0xBF, 0x00]) + bytes([0xAC, 0x00])  # to 519
    rec = opju_style_record(stream, 0)
    assert rec is not None and not isinstance(rec, ShortRecord)
    assert rec[18 : 18 + 4] == bytes(
        [1, 2, 3, 4]
    )  # the 192 bytes landed where the grammar puts them


# ── realdata: the corpus projects that hold 515-byte records ──────────────────

_TILAPIA = "origin/public/shawxgf_APFD-in-RAS-affect-tilapia-s-growth/生化指标非线性.opju"
_FIG4 = "origin/public/cropsinsilico_GRN_Model/Figure4.opju"


def _curve_records(raw: bytes) -> list[bytes | None]:
    """Every curve token's record of the project, as the figure reader reads it."""
    import quantized.io.origin_project.opju_figure_curves as fc

    seen: list[bytes | None] = []
    real = fc.opju_style_record

    def spy(b: bytes, pos: int) -> bytes | None:
        out = real(b, pos)
        seen.append(out)
        return out

    fc.opju_style_record = spy  # type: ignore[assignment]
    try:
        from quantized.io.origin_project.figures_opju import extract_figures_opju

        extract_figures_opju(raw, row_windows=True)
    finally:
        fc.opju_style_record = real  # type: ignore[assignment]
    return seen


@pytest.mark.realdata
@pytest.mark.parametrize("rel", [_TILAPIA, _FIG4])
def test_realdata_every_curve_record_of_a_515_project_reads(rel: str) -> None:
    path: Path = origin_corpus_dir().parent / rel
    if not has_project(path):
        pytest.skip(f"{rel} not present")
    records = _curve_records(path.read_bytes())
    assert len(records) > 30
    assert all(r is not None for r in records)  # 0 unreadable; 296 were None before
    types = {r[76] for r in records if r is not None}
    assert types <= {200, 201, 202, 203, 231}, types
