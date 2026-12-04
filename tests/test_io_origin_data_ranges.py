"""The packed data-range records of an ``.opju`` (ledger F-677): a synthetic chunk walk and a
corpus census whose expectations are read from Origin's own axes at run time."""

from __future__ import annotations

import json
import os
import re
import struct
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opju_data_ranges import read_range_records

_GUO = "public/GuoBaolin0724_DyResEL_Ratio-i/DyResEL/2_origin_example_draw.opju"


def _lit(data: bytes) -> bytes:
    out = b""
    for i in range(0, len(data), 127):
        part = data[i : i + 127]
        out += bytes([len(part)]) + part
    return out


def _chunk(tag: int, head: bytes, body: bytes) -> bytes:
    """``<tag> 11 11 11 <head> <body>`` packed: the tag literal, ``11 11 11`` as one run."""
    return _lit(bytes([tag])) + b"\xc0\x11" + _lit(head + body)


def _name(s: str) -> bytes:
    raw = s.encode() + b"\x00"
    return struct.pack("<I", len(raw)) + raw


def _blob(oid: int, sheets: list[int], rngs: list[tuple[str, int, int, int, int]]) -> bytes:
    refs = struct.pack(f"<{len(sheets)}I", *sheets)
    out = _chunk(0x27, b"\x00\x00\x01\x00", struct.pack("<II", oid, len(refs)) + refs)
    for nm, r1, c1, r2, c2 in rngs:
        out += _chunk(0x34, b"\x03\x00\x01\x00", struct.pack("<4i", r1, c1, r2, c2) + _name(nm))
    return out


def test_synthetic_records_link_by_id() -> None:
    a = _blob(
        0x0370, [0x35D] * 3, [("X", -4, 1, -4, 62), ("Y", 0, 0, 124, 0), ("Z", 0, 1, 124, 62)]
    )
    sub = _chunk(
        0x27, b"\x00\x00\x01\x00", struct.pack("<II", 0x0371, 4) + struct.pack("<I", 0x35D)
    )
    sub += _chunk(0x33, b"\x05\x00\x01\x00", _name("VM3__0"))
    sub += _chunk(0x34, b"\x03\x00\x01\x00", struct.pack("<4i", 0, 1, 2, -1) + _name("Z"))
    blob = b"\x00" * 20 + a + sub + b"\x00" * 10
    recs = read_range_records(b"junk" * 50 + blob)
    r = recs[0x0370]
    assert r.sheet_ids == (0x35D,) * 3 and r.name == ""
    assert [(g.name, g.r1, g.c1, g.r2, g.c2) for g in r.ranges] == [
        ("X", -4, 1, -4, 62),
        ("Y", 0, 0, 124, 0),
        ("Z", 0, 1, 124, 62),
    ]
    assert recs[0x0371].name == "VM3__0" and recs[0x0371].ranges[0].r2 == 2


def test_synthetic_duplicate_id_with_other_content_is_dropped() -> None:
    one = _blob(7, [1], [("Z", 0, 0, 1, 1)])
    two = _blob(7, [1], [("Z", 0, 0, 5, 5)])
    assert 7 not in read_range_records(b"\x00" * 8 + one + b"\x00" * 6000 + two)


def test_no_tail_gives_nothing() -> None:
    assert read_range_records(b"plain bytes without any packed table" * 20) == {}


def test_corpus_z_range_equals_the_axes_origin_draws() -> None:
    """Guo's virtual matrices: some record's Z range has the size Origin's axes read back."""
    path = origin_corpus_dir() / _GUO
    if not has_project(path):
        pytest.skip("Guo project missing")
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35", Path.home() / "origin_specimens_w35"))
    oracle = root / "axis_reverse_oracle" / "axis_reverse.json"
    if not oracle.is_file():
        pytest.skip("no axis oracle")
    axes = json.loads(oracle.read_text(encoding="utf-8")).get(_GUO)
    if not axes:
        pytest.skip("Guo not in the axis oracle")
    sizes = {
        (round(abs(lay["x_to"] - lay["x_from"])), round(abs(lay["y_to"] - lay["y_from"])))
        for pg in axes["pages"]
        for lay in pg["layers"]
    }
    recs = read_range_records(path.read_bytes())
    zs = {
        (g.c2 - g.c1 + 1, g.r2 - g.r1 + 1)
        for r in recs.values()
        for g in r.ranges
        if g.name == "Z" and g.r2 >= 0 and g.c2 >= 0
    }
    assert sizes & zs, (sizes, zs)
    assert all(re.fullmatch(r"[A-Za-z_][\w]*", g.name) for r in recs.values() for g in r.ranges)
