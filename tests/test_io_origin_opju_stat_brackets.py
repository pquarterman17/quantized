"""The brackets of an Origin box page and the box pitch they prove (ledger F-427, F-428).

Synthetic bytes use the real packing grammar (a small 16-token block, then an LZ4 block of the
120 data bytes) with invented numbers; the realdata tests compute their expectation at run time
from the file and, where they read Origin's own answer, from the local oracle (skipped without it).
"""

from __future__ import annotations

import json
import struct
from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project import opju_stat_brackets as sb

# the 16 token bytes of the small block every bracket carries (33 bytes unpacked, size field 120)
_SMALL = bytes.fromhex("0608e4001b01789001e480041b010000")


def _lz4_literals(data: bytes) -> bytes:
    """An LZ4 block holding ``data`` as one literal run."""
    n = len(data)
    head = bytes([0xF0, n - 15]) if n < 270 else bytes([0xF0, 255, n - 15 - 255])
    return head + data


def _data(x1: float, y1: float, x2: float, y2: float, bar: float, points: int = 2) -> bytes:
    u = bytearray(120)
    struct.pack_into("<d", u, 48, bar)
    struct.pack_into("<I", u, 80, points)
    struct.pack_into("<4d", u, 84, x1, y1, x2, y2)
    return bytes(u)


def _packed(u: bytes) -> bytes:
    return b"\x00\x80\x10" + _SMALL + b"\x00\x00\x00" + _lz4_literals(u)


def test_the_body_unpacks_to_the_ends_and_the_bar() -> None:
    b = _packed(_data(1.2, 3.1, 2.8, 3.1, 3.6))
    u = sb._body(b, 0, len(b))
    assert u is not None and len(u) == 120
    one = sb._bracket(u, "Bracket4", False)
    assert one == {
        "name": "Bracket4", "x1": 1.2, "y1": 3.1, "x2": 2.8, "y2": 3.1, "bar": 3.6, "hidden": False,
    }
    assert sb._bracket(u, "B", True)["hidden"] is True  # type: ignore[index]


@pytest.mark.parametrize(
    "u",
    [
        _data(1.0, 1.0, 2.0, 1.0, 2.0, points=3),  # not two points
        _data(1.0, 1.0, 1.0, 1.0, 2.0),  # no width
        _data(float("nan"), 1.0, 2.0, 1.0, 2.0),
        _data(1.0, 1.0, 2.0, 1.0, float("inf")),
        _data(1e12, 1.0, 2.0, 1.0, 2.0),
    ],
)
def test_a_bracket_that_does_not_read_exactly_is_left_out(u: bytes) -> None:
    assert sb._bracket(u, "Bracket", False) is None


def test_a_body_that_is_not_the_packed_form_reads_nothing() -> None:
    good = _packed(_data(1.0, 1.0, 2.0, 1.0, 2.0))
    assert sb._body(b"\x01" + good[1:], 0, len(good)) is None  # not the 00 80 lead-in
    assert sb._body(good[:-3], 0, len(good) - 3) is None  # a truncated LZ4 block
    assert sb._body(good, 0, 10) is None  # past the page


def test_group_positions_follow_the_wire_fixture() -> None:
    wire = json.loads(
        (Path(__file__).parent / "fixtures" / "wire" / "stat_box_positions.json").read_text(
            encoding="utf-8"
        )
    )
    for case in wire["cases"]:
        if case["positions"] is None:
            continue
        assert sb.group_positions(case["texts"], wire["pitch"]) == pytest.approx(case["positions"])


def test_the_pitch_is_claimed_only_when_the_bracket_ends_fit_it() -> None:
    texts = ["1", "1", "1", "2", "2", "2"]
    fits = [{"x1": 1.2, "x2": 2.8}, {"x1": 4.19, "x2": 5.0}]
    assert sb.group_pitch_proof(fits, texts) == sb.PITCH
    assert sb.group_pitch_proof([{"x1": 1.0, "x2": 3.0}], texts) is None  # boxes at the integers
    assert sb.group_pitch_proof([], texts) is None  # no bracket, no proof
    no_text = ["1", "", "1", "2", "2", "2"]
    assert sb.group_pitch_proof(fits, no_text) is None  # a column with no text
    one_off = [{"x1": 1.2, "x2": 2.8}, {"x1": 4.2, "x2": 5.8}, {"x1": 4.2, "x2": 5.9}]
    assert sb.group_pitch_proof(one_off, texts) == sb.PITCH  # hand-placed ends within the limit
    assert sb.group_pitch_proof([{"x1": 1.2, "x2": 3.0}], texts) is None  # an end 0.2 off


_SIG = "public/he-xiaolin_Online-perceived-risk-study/Fig2/Significance_boxplot.opju"
_ORACLE = Path.home() / "origin_specimens_w35" / "page_size_oracle" / "page_size.json"


@pytest.mark.realdata
def test_realdata_every_bracket_reads_and_its_centre_is_origins_own() -> None:
    path = origin_corpus_dir() / _SIG
    if not has_project(path) or not _ORACLE.is_file():
        pytest.skip("the project or the page oracle is not present")
    from quantized.io.origin_project.opju_page_titles import page_span

    oracle = json.loads(_ORACLE.read_text(encoding="utf-8"))
    entry = next(v for k, v in oracle.items() if k.endswith(_SIG))
    b = path.read_bytes()
    read = 0
    for page in entry["pages"]:
        objects = page["layers"][0]["objects"]
        want = {o["name"]: o for o in objects if o["name"].lower().startswith("bracket")}
        span = page_span(b, page["name"])
        if not want or span is None:
            continue
        got = {x["name"]: x for x in sb.read_brackets(b, *span)}
        assert set(want) <= set(got), page["name"]
        for name, o in want.items():
            assert (got[name]["x1"] + got[name]["x2"]) / 2 == pytest.approx(o["x"], abs=0.02)
            read += 1
    assert read > 100


@pytest.mark.realdata
def test_realdata_every_significance_page_carries_the_proven_pitch() -> None:
    path = origin_corpus_dir() / _SIG
    if not has_project(path):
        pytest.skip("the project is not present")
    from quantized.routes.parsers import _import_with_books

    payload, _ = _import_with_books(path)
    pages = [f for f in payload["figures"] if f.get("stat_boxes_at_k")]
    assert len(pages) == 16
    assert all(f.get("stat_group_pitch") == sb.PITCH for f in pages)
