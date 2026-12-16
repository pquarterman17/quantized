"""Origin's per-plot data labels of a column / bar plot: every field read, none guessed (F-1250).

Synthetic records pin each proven field and the fail-closed rules; the ``realdata`` anchors read
TEA_ExcelGraphs (percent labels, centred and outside the bar's end, with offsets) and
``Fig2.a&b`` (the half-point size) against Origin's own read-back recorded for the lane
(``tools/plot_corpus/bar_label_census.py``).
"""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any

import pytest

from quantized.io.origin_project.opju_data_labels import data_label_fields, label_format_text


def _record(
    *,
    kind: int = 203,
    pos: int = 3,
    form: int = 1,
    size: int = 14,
    half: bool = False,
    colour: int = 0,
    xoff: int = 0,
    yoff: int = 0,
    rotate: int = 0,
    on: bool = True,
) -> bytes:
    r = bytearray(519)
    r[76] = kind
    r[372] = pos | (0x10 if on else 0)
    r[394] = form
    r[122] = size
    r[131] = 4 if half else 0
    r[120] = rotate
    struct.pack_into("<I", r, 134, colour)
    struct.pack_into("<HH", r, 126, xoff, yoff)
    return bytes(r)


def _stream(text: str) -> bytes:
    """The object after a record: ``c0 11 05 <n> 00 01 00 <k> 80 <k+1> <text> 00 ...``."""
    head = b"\xc0\x11\x05\x74\x00\x01\x00"
    if not text:
        return b"junk" + head + b"\x01\x81\x01\x2b" + b"\x00" * 8
    k = len(text) + 1
    return b"junk" + head + bytes([k, 0x80, k + 1]) + text.encode() + b"\x00\x2b" + b"\x00" * 8


def _read(rec: bytes, text: str | None = "") -> dict[str, Any]:
    b = b"" if text is None else _stream(text)
    return data_label_fields(rec, label_format_text(b, 0, len(b)))


def test_the_default_column_label_is_the_y_value_outside_the_end() -> None:
    assert _read(_record()) == {
        "dataLabels": {"what": "y", "position": "end", "size": 14.0, "color": "#000000"}
    }


def test_centre_size_half_point_colour_format_and_offsets() -> None:
    rec = _record(pos=0, size=4, half=True, colour=1, xoff=52, yoff=9, kind=215)
    got = _read(rec, "#%")["dataLabels"]
    assert got == {
        "what": "y",
        "position": "centre",
        "size": 4.5,
        "color": "#FF0000",
        "format": "#%",
        "offset": [52, 9],
    }


def test_automatic_and_direct_colours() -> None:
    assert _read(_record(colour=0xFFFFFFF7))["dataLabels"]["color"] == "auto"
    assert _read(_record(colour=0x01_10_20_30))["dataLabels"]["color"] == "#302010"


@pytest.mark.parametrize(
    "rec",
    [
        _record(pos=1),  # a position no specimen separates
        _record(form=4),  # a label column, not the Y value
        _record(form=0),  # the X value
        _record(rotate=10),  # rotated text
        _record(colour=0x00080066),  # a colour map
        _record(xoff=5000),  # not a plausible offset
        _record(size=0),
    ],
)
def test_anything_unproven_is_refused_so_its_page_draws_no_label(rec: bytes) -> None:
    assert _read(rec) == {"dataLabels": {"refused": True}}


@pytest.mark.parametrize("rec", [_record(on=False), _record(kind=200)])  # labels off; a line plot
def test_no_labels_reads_as_nothing(rec: bytes) -> None:
    assert _read(rec) == {}


@pytest.mark.parametrize("text", ["$(p,.0)%", "0.00", ".1", None])
def test_a_format_no_specimen_proves_is_refused(text: str | None) -> None:
    assert _read(_record(), text) == {"dataLabels": {"refused": True}}


def test_the_format_string_shapes() -> None:
    assert label_format_text(_stream("#%"), 0, 99) == "#%"
    assert label_format_text(_stream(""), 0, 99) == ""
    assert label_format_text(b"no header here", 0, 14) is None


_TEA = "origin/public/niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju"
_FIG2 = "origin/public/stunnerx_CTDHNN-data-code/code/fig2/plot/Fig2.a&b_20250604.opju"


def _labels(corpus_dir: Path, rel: str) -> dict[str, list[dict[str, Any]]]:
    from test_io_origin_opju_x_free_plots import _import

    figs, _books = _import(corpus_dir, rel)
    return {
        f["name"]: [c["dataLabels"] for c in f["curves"] if "dataLabels" in c] for f in figs
    }


@pytest.mark.realdata
def test_realdata_tea_labels_equal_origins_read_back(corpus_dir: Path) -> None:
    got = _labels(corpus_dir, _TEA)
    pct = {"what": "y", "color": "#000000", "format": "#%"}
    assert got["Graph9"] == [
        {**pct, "position": "centre", "size": 16.0, "offset": [52, 9]},
        {**pct, "position": "centre", "size": 16.0, "offset": [52, 9]},
    ]
    assert got["Graph19"] == [{**pct, "position": "end", "size": 22.0, "offset": [32, 4]}]
    assert [(d["size"], d.get("offset")) for d in got["Graph13"]] == [
        (16.0, None),
        (20.0, None),
        (20.0, [40, 0]),
    ]
    assert all("format" not in d and d["position"] == "end" for d in got["Graph13"])


@pytest.mark.realdata
def test_realdata_fig2_half_point_sizes(corpus_dir: Path) -> None:
    sizes = sorted(d["size"] for ds in _labels(corpus_dir, _FIG2).values() for d in ds)
    assert sizes == [4.5] * 6 + [6.0] * 4 + [12.0] * 2
