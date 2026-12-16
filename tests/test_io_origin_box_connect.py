"""A box layer's "connect the data points" switch (F-1230, ``opju_box_connect``).

Synthetic streams pin the reader's shape; the ``realdata`` anchors read the Degree-of-impact
project (``zihaonian_MCM``): Graph1, Graph306 layer 1 and Graph125 join their rows' points in
Origin (COM read-back 1), Graph124, Graph2 and Graph306 layer 2 do not.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from quantized.io.origin_project.opju_box_connect import connect_flag, layer_connect_flags
from quantized.io.origin_project.opju_page_titles import page_span
from quantized.io.origin_project.opju_stat_box_settings import page_box_layers

_NAME = b"S_HISTOGRAM" + b"A" * 32


def _object(flags: int, *, anchor: bytes = b"\x01\x3c", tail: bytes = b"\x80\x3f") -> bytes:
    """A ``_HISTOGRAM`` object whose token stream expands to the flag block."""
    body = anchor + bytes([flags]) + b"\x00\x00\x00\x03\x00\x00\x00\x00" + tail
    toks = b"\x01\x58\x80" + b"\x09" + b"\x98\x03\x40\xb3\x30\x03\x00\x00\x06" + bytes([len(body)])
    toks += body
    return _NAME + b"\x04\x01\x11\x00<OriginStorage/>\x00\x00\x0a" + bytes([len(toks)]) + toks


@pytest.mark.parametrize("flags,want", [(0x34, True), (0x30, False), (0x31, False), (0x04, True)])
def test_the_bit_is_the_switch(flags: int, want: bool) -> None:
    assert connect_flag(_object(flags), 1) is want


def test_a_stream_that_does_not_read_gives_nothing() -> None:
    assert connect_flag(_object(0x34, anchor=b"\x01\x3d"), 1) is None  # no flag anchor
    assert connect_flag(_object(0x34, tail=b"\x00\x00"), 1) is None  # constant missing
    assert connect_flag(b"S_HISTOGRAM" + b"\x00" * 600, 1) is None  # no stream


def test_the_head_plot_of_a_layer_decides() -> None:
    page = b"_BCO2" + _object(0x34) + _object(0x30) + b"_BCO2" + _object(0x30) + _object(0x34)
    assert layer_connect_flags(page) == [True, False]
    assert layer_connect_flags(b"_BCO2 nothing") == [None]


_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_degree_pages_match_origins_read_back(corpus_dir: Path) -> None:
    path = corpus_dir / _DEGREE
    if not path.is_file():
        pytest.skip("Degree of impact not present")
    b = path.read_bytes()

    def flags(name: str) -> list[bool | None]:
        span = page_span(b, name)
        assert span is not None
        return layer_connect_flags(b[span[0] : span[1]])

    assert flags("Graph1") == [True]
    assert flags("Graph306") == [True, False]
    assert flags("Graph125") == [True]
    assert flags("Graph124") == [False]
    assert flags("Graph2") == [False]
    span = page_span(b, "Graph125")
    assert span is not None
    (layer,) = page_box_layers(b, span) or [None]
    assert layer is not None and layer["connect_data"] is True
    span = page_span(b, "Graph124")
    assert span is not None
    (plain,) = page_box_layers(b, span) or [None]
    assert plain is not None and "connect_data" not in plain
