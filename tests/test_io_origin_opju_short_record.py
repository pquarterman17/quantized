"""The 515-byte curve record of an older Origin build in ``.opju`` (ledger F-520, F-580).

A current build's curve token expands to a 519-byte record; a build of 2019 and before stores one
of 515. The packed object states its own length, so both are read by the packing's own reader
(``opju_style_record``); any other length is no record.
"""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from origin_packing import pack_record
from quantized.io.origin_project.curve_style_color import style_fields
from quantized.io.origin_project.opju_style_record import (
    RECORD_LEN,
    SHORT_RECORD_LEN,
    opju_style_record,
)


def _stored(total: int, plot: int = 203) -> bytes:
    """A record of ``total`` bytes as stored: ``01`` first, the id at 4, the plot type at 76."""
    buf = bytearray(total)
    buf[0] = 1
    struct.pack_into("<H", buf, 4, 7)
    buf[6] = 0x21
    buf[76] = plot
    buf[200:230] = bytes(range(1, 31))
    return bytes(buf)


def test_a_515_byte_object_is_a_record_padded_to_519() -> None:
    rec = opju_style_record(*pack_record(_stored(SHORT_RECORD_LEN)))
    assert rec is not None and len(rec) == RECORD_LEN
    assert rec[76] == 203  # the plot type of a column
    assert struct.unpack_from("<H", rec, 4)[0] == 7
    assert rec[SHORT_RECORD_LEN:] == bytes(4)


def test_a_519_byte_object_is_read_as_it_is() -> None:
    stored = _stored(RECORD_LEN)
    rec = opju_style_record(*pack_record(stored))
    assert rec == stored
    assert style_fields(rec).get("style") is None  # a plot type that is not a line / scatter


@pytest.mark.parametrize("total", [511, 514, 516, 518, 520, 560])
def test_an_object_of_another_length_is_no_record(total: int) -> None:
    """Only 515 and 519 are record lengths: never a guess in between."""
    assert opju_style_record(*pack_record(_stored(total))) is None


def _record(kind: int, plot: int) -> bytes:
    """A 519-byte record: symbol shape 2 (circle) of 6 pt, symbol colour 0 (black) with the
    restyled-symbol terminator, an explicit line colour (red)."""
    buf = bytearray(519)
    buf[23], buf[76] = kind, plot
    buf[17] = 0 if plot == 201 else 1  # line.connect (0 = no line, F-542)
    struct.pack_into("<H", buf, 21, 250)
    struct.pack_into("<H", buf, 25, 3000)
    struct.pack_into("<I", buf, 302, 0xFFFFFFF7)  # the fill: auto
    struct.pack_into("<I", buf, 306, 0)  # symbol colour: palette 0
    buf[310] = 0x28  # not the default 0xff: a restyled symbol
    struct.pack_into("<I", buf, 362, 0x010000EF)  # line colour #EF0000
    return bytes(buf)


def test_a_restyled_symbol_colour_of_zero_is_black_in_a_short_record_too() -> None:
    """No record is withheld for its length any more (F-542)."""
    out = style_fields(_record(2, 201))
    assert out["color"] == "#000000" and out["symbol"] == "circle" and out["symbolSize"] == 6.0


def test_a_line_symbol_plot_of_a_short_record_keeps_its_symbol_and_width() -> None:
    out = style_fields(_record(2, 202))
    assert out["style"] == "line_symbol" and out["symbol"] == "circle"
    assert out["symbolSize"] == 6.0 and out["lineWidth"] == 0.5


def test_a_run_of_zeros_followed_by_a_run_of_equal_bytes_is_read() -> None:
    """The case the chunk grammar lost (F-521): ``85 c0 66`` is 8 zeros, then three ``66``."""
    stored = bytearray(_stored(RECORD_LEN))
    stored[76:79] = bytes((0xCB, 0xCB, 0xCB))
    stored[60:68] = bytes(8)
    stored[68:71] = bytes((0x66,) * 3)
    b, tp = pack_record(bytes(stored))
    assert bytes((0xC0, 0x66)) in b
    rec = opju_style_record(b, tp)
    assert rec == bytes(stored)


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
