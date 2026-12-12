"""A layer's right-hand Y range, read from its ``_cart_object`` attachment (F-970).

The ``09 00`` / ``12 00`` / ``01 00`` pairs F-966 could not place are LZ4 match offsets: the layer
record is an LZ4 block, and its unpacked bytes are a two-group tree whose right-axis leaf holds
``From``, ``To`` and the step as plain value-specs. Synthetic trees for the shape (CI); the corpus
anchors and the 18 range specimens (``QZ_ORIGIN_SPECIMENS_W35`` or ``~/origin_specimens_w35``,
read back from Origin by ``stat_right_y_oracle.py ranges``) skip without their files.
"""

from __future__ import annotations

import json
import os
import struct
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import drop_empty_library_books, read_origin_project_all
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_right_axis_range import (
    cart_objects,
    page_right_range,
    parse_cart,
    right_axis_range,
)

_FLAGS = bytes.fromhex("06 24 00 b8 0f c0 0f 82 10 06 00 80 01 89 90 01 00 00 a0 06 80 00 33 02 10")
_ZPL = origin_corpus_dir() / (
    "public/howgoods_Diamond-color-centers-python-code/Origin/ZPL_violin.opju"
)
real = pytest.mark.realdata


def _vint(n: int) -> bytes:
    out = bytearray()
    while True:
        c = n & 0x7F
        n >>= 7
        out.append(c | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _value(v: float) -> bytes:
    return b"\x50" + struct.pack("<d", v)  # the full-precision value-spec


def _node(item: bytes, kids: list[bytes] | None = None) -> bytes:
    out = _vint(len(item)) + item + b"\x00"
    if kids is not None:
        out += _vint(len(kids)) + b"".join(kids) + b"\x00"
    return out


def _leaf(flags: bytes, payload: bytes = b"") -> bytes:
    return _node(b"\x0d\x04" + bytes([len(flags)]) + flags + b"\x00" + payload + b"\x00")


def _tree(right_leaf: bytes) -> bytes:
    plain = _leaf(bytes.fromhex("8c 01 01 81 01 20"))
    group = _node(b"\x0d\x04\x01\x8c\x00", [plain, plain])
    ygroup = _node(b"\x0d\x04\x01\x8c\x00", [plain, right_leaf])
    return _node(b"", [group, ygroup]) + b""


def _packed(d: bytes) -> bytes:
    """``d`` as the attachment stores it: an LZ4 block of one literal run."""
    lit = len(d)
    token = bytearray([min(lit, 15) << 4])
    rest = lit - 15
    while rest >= 0:
        token.append(min(rest, 255))
        rest -= 255
        if token[-1] != 255:
            break
    block = bytes(token) + d
    head = b"_cart_object\x05\x01" + _vint(len(block) + 4) + b"\x00"
    return head + struct.pack("<I", lit) + block


def _range_leaf(lo: float, hi: float, step: float) -> bytes:
    return _leaf(_FLAGS, _value(lo) + _value(hi) + _value(step) + b"\x00\x01\x08")


def test_a_right_leaf_with_its_own_range_reads_from_to_and_step() -> None:
    d = _tree(_range_leaf(-0.1, 0.9, 0.1))
    assert parse_cart(d) is not None
    assert right_axis_range(d) == {"from": -0.1, "to": 0.9, "step": 0.1}


@pytest.mark.parametrize(
    "lo,hi", [(0.0, 1.0), (-5.0, 5.0), (0.001, 0.002), (1e-9, 3e9), (2.0, 2.0)]
)
def test_the_values_are_whatever_the_value_specs_hold(lo: float, hi: float) -> None:
    got = right_axis_range(_tree(_range_leaf(lo, hi, 0.2)))
    assert got is not None and (got["from"], got["to"]) == (lo, hi)


def test_short_value_specs_read_too() -> None:
    leaf = _leaf(_FLAGS, b"\x64" + b"\x1a\xf0\x3f" + b"\x11\x40")  # 0.0, 1.0, 2.0
    assert right_axis_range(_tree(leaf)) == {"from": 0.0, "to": 1.0, "step": 2.0}


def test_an_ordinary_right_leaf_reads_nothing() -> None:
    plain = _leaf(bytes.fromhex("80 01 10 84 01 08 80 14"), _value(0.5) * 3)
    assert right_axis_range(_tree(plain)) is None


def test_a_tree_that_does_not_end_where_the_bytes_end_is_refused() -> None:
    d = _tree(_range_leaf(0.0, 1.0, 0.2))
    assert right_axis_range(d + b"\x00") is None
    assert right_axis_range(d[:-1]) is None
    assert right_axis_range(b"") is None


def test_a_missing_value_is_not_a_range() -> None:
    assert right_axis_range(_tree(_leaf(_FLAGS, b"\x65" + _value(1.0) * 2))) is None


def test_the_attachment_is_unpacked_by_its_frame() -> None:
    d = _tree(_range_leaf(0.2, 0.7, 0.2))
    blob = b"junk" + _packed(d) + b"tail"
    assert cart_objects(blob) == [d]
    assert cart_objects(blob[:-12]) == []  # a frame cut short is not read


def test_a_frame_with_a_wrong_size_is_skipped() -> None:
    d = _tree(_range_leaf(0.2, 0.7, 0.2))
    frame = bytearray(_packed(d))
    i = frame.index(b"\x00", len(b"_cart_object\x05\x01") + 1) + 1
    frame[i] ^= 0x01  # the stated size is off by one
    assert cart_objects(bytes(frame)) == []


# ---- anchors: the corpus and the Origin-read specimens ------------------------------------------


@real
@pytest.mark.skipif(not has_project(_ZPL), reason="corpus project absent")
def test_zpl_16violins_reads_the_right_range_origin_reports() -> None:
    raw = _ZPL.read_bytes()
    assert page_right_range(raw, "ZPL_16violins") == {"from": -0.1, "to": 0.9, "step": 0.1}


@real
@pytest.mark.skipif(not has_project(_ZPL), reason="corpus project absent")
def test_the_refused_figure_carries_the_range_next_to_its_columns() -> None:
    raw = _ZPL.read_bytes()
    prim, books = read_origin_project_all(_ZPL, raw=raw)
    figs, _ = origin_figures_and_fidelity(
        raw, ".opju", drop_empty_library_books(books), primary=prim
    )
    fig = next(f for f in figs if f.get("name") == "ZPL_16violins")
    assert fig["stat_right_y_range"] == {"from": -0.1, "to": 0.9, "step": 0.1}
    assert fig["stat_right_y"]["right"]  # the columns on the right are still named


def _specimens() -> Path:
    base = os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or str(Path.home() / "origin_specimens_w35")
    return Path(base) / "stat_right_y"


@real
@pytest.mark.skipif(not (_specimens() / "ranges.json").exists(), reason="specimens absent")
def test_the_range_specimens_read_back_exactly_as_origin_reports_them() -> None:
    rows = json.loads((_specimens() / "ranges.json").read_text(encoding="utf-8"))
    assert len(rows) >= 22  # huge, tiny, negative and left-equal ranges included
    for r in rows:
        raw = (_specimens() / f"range_{r['n']}.opju").read_bytes()
        got = page_right_range(raw, "Graph1")
        assert got is not None, r["set"]
        assert [got["from"], got["to"]] == r["y2"], r["set"]


@real
@pytest.mark.skipif(
    not (_specimens() / "violin_s1b_right_axis_shown.opju").exists(), reason="absent"
)
def test_before_the_axis_is_independent_there_is_no_range() -> None:
    for tag in ("s0_left", "s1_p2right", "s1b_right_axis_shown"):
        raw = (_specimens() / f"violin_{tag}.opju").read_bytes()
        assert page_right_range(raw, "Graph1") is None, tag
    raw = (_specimens() / "violin_s2_independent.opju").read_bytes()
    assert page_right_range(raw, "Graph1") is not None


@real
@pytest.mark.skipif(not (_specimens() / "box_s3_ranges.opju").exists(), reason="specimens absent")
def test_a_box_page_reads_the_range_it_was_given() -> None:
    raw = (_specimens() / "box_s3_ranges.opju").read_bytes()
    got = page_right_range(raw, "Graph1")
    assert got is not None and (got["from"], got["to"]) == (0.2, 0.7)
    assert page_right_range((_specimens() / "box_s1_p2right.opju").read_bytes(), "Graph1") is None
