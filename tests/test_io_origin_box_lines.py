"""The mean line of a box layer (F-1300, ``opju_box_lines``).

A synthetic stream pins the record layout; the ``realdata`` anchors read the Degree-of-impact
project (Graph124: automatic 2 pt, COM ``MeanColor`` -9 / ``MeanWidth`` 2) and ``Graph4A`` (palette
colour, 1.5 pt) as Origin's read-back says.
"""

from __future__ import annotations

import struct
from pathlib import Path

import pytest

from quantized.io.origin_project.opju_box_lines import AUTO, layer_mean_lines, mean_line
from quantized.io.origin_project.opju_page_titles import page_span

_NAME = b"S_HISTOGRAM" + b"A" * 32


def _object(flags: int, colour: int, width: int, dash: int = 0) -> bytes:
    """A ``_HISTOGRAM`` object whose stream holds the mean record 31 bytes before ``01 3c``."""
    rec = struct.pack("<IHB", colour, width, dash) + b"\x01"  # mean record
    pad = bytes(23)  # median, data and percentile records, the last one's 01 is the flags'
    body = rec + pad + b"\x01\x3c" + bytes([flags]) + b"\x00\x00\x00\x03\x00\x00\x00\x00\x80\x3f"
    toks = b"\x01\x58\x80" + b"\x09" + b"\x98\x03\x40\xb3\x30\x03\x00\x00\x06" + bytes([len(body)])
    toks += body
    return _NAME + b"\x04\x01\x11\x00<OriginStorage/>\x00\x00\x0a" + bytes([len(toks)]) + toks


def test_an_automatic_two_point_line() -> None:
    got = mean_line(_object(0x31, 0xFFFFFFF7, 1000), 1)
    assert got == {"color": AUTO, "width": 2.0}


def test_a_direct_colour_and_a_palette_index() -> None:
    assert mean_line(_object(0x01, 0x010054E9, 750), 1) == {"color": "#E95400", "width": 1.5}
    got = mean_line(_object(0x01, 0, 500), 1)
    assert got is not None and got["color"].startswith("#")


def test_off_dashed_or_unreadable_lines_read_nothing() -> None:
    assert mean_line(_object(0x30, 0xFFFFFFF7, 1000), 1) is None  # switch off
    assert mean_line(_object(0x31, 0xFFFFFFF7, 1000, dash=2), 1) is None  # dashed
    assert mean_line(_object(0x31, 0x00080066, 1000), 1) is None  # a colour map
    assert mean_line(_object(0x31, 0xFFFFFFF7, 20000), 1) is None  # 40 pt
    assert layer_mean_lines(b"_BCO2 nothing") == [None]


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_degree_mean_lines_match_origins_read_back(corpus_dir: Path) -> None:
    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()

    def lines(name: str) -> list[dict[str, object] | None]:
        span = page_span(b, name)
        assert span is not None
        return layer_mean_lines(b[span[0] : span[1]])

    assert lines("Graph124") == [{"color": AUTO, "width": 2.0}]
    assert lines("Graph4A") == [{"color": "#E95400", "width": 1.5}]
    for off in ("Graph1", "Graph2", "Graph125", "Graph306", "Graph10"):
        assert all(x is None for x in lines(off))
