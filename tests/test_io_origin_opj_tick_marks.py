"""An axis whose tick MARKS are not both out is said so (F-1067)."""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_tick_marks import opj_axis_look, opj_tick_marks
from quantized.io.origin_project.tick_marks import TICK_STYLES, tick_marks_of_records


def _records(x: int, y: int, *, side_id: bytes = b"\xf7\xff", low: int = 0) -> list[bytes]:
    """Twelve 519-byte axis records; the tick style (the high nibble of byte 37) of X (record 3)
    and Y (record 9) is given."""
    out = [bytearray(519) for _ in range(12)]
    for rec in out:
        rec[6] = 0x0B
    for i in (2, 4, 8, 10):
        out[i][15:17] = side_id
    out[3][37] = (x << 4) | low
    out[9][37] = (y << 4) | low
    return [bytes(r) for r in out]


def test_a_plain_outward_axis_claims_nothing() -> None:
    assert tick_marks_of_records(_records(10, 10)) == {}  # an .opj default: major and minor out
    assert tick_marks_of_records(_records(2, 2)) == {}  # an .opju default: major out only


def test_each_proven_style_reads_its_directions() -> None:
    got = tick_marks_of_records(_records(5, 1))
    assert got == {
        "tick_marks": {
            "x": {"major": "in", "minor": "in"},
            "y": {"major": "in", "minor": "none"},
        }
    }
    assert tick_marks_of_records(_records(0, 10)) == {
        "tick_marks": {"x": {"major": "none", "minor": "none"}}
    }
    assert tick_marks_of_records(_records(15, 9)) == {
        "tick_marks": {
            "x": {"major": "both", "minor": "both"},
            "y": {"major": "in", "minor": "out"},
        }
    }
    assert tick_marks_of_records(_records(4, 12)) == {
        "tick_marks": {
            "x": {"major": "none", "minor": "in"},
            "y": {"major": "none", "minor": "both"},
        }
    }
    assert set(TICK_STYLES) == {0, 1, 2, 4, 5, 8, 9, 10, 12, 15}


def test_an_unproven_style_claims_nothing_and_the_low_nibble_is_not_read() -> None:
    assert tick_marks_of_records(_records(3, 6)) == {}  # 3, 6: never seen in the corpus
    one = tick_marks_of_records(_records(5, 10, low=1))  # the low nibble is another field
    assert one == {"tick_marks": {"x": {"major": "in", "minor": "in"}}}


def test_a_layer_that_is_not_the_twelve_plain_records_claims_nothing() -> None:
    recs = _records(5, 5)
    assert tick_marks_of_records(recs[:11]) == {}
    assert tick_marks_of_records([*recs, recs[0]]) == {}
    assert tick_marks_of_records(_records(5, 5, side_id=b"\x00\x00")) == {}


def test_the_blocks_wrapper_reads_the_layers_axis_records() -> None:
    anchor = bytearray(519)
    anchor[6] = 0x07
    blocks = [
        (385, b"\0" * 385),
        *((519, r) for r in _records(5, 10)),
        (519, bytes(anchor)),
    ]
    assert opj_tick_marks(blocks, 0, len(blocks)) == {
        "tick_marks": {"x": {"major": "in", "minor": "in"}}
    }


@pytest.mark.realdata
def test_xrd1_tick_marks_match_origins_ticks_read_back() -> None:
    """COM read-back of XRD1 Graph1 (Origin 2026b): ``layer.x.ticks`` is 0 on layers 4 to 6,
    ``layer.y.ticks`` is 1 on layer 4 (major in, no minor) and 0 on layers 5 and 6."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {f["layer"]: f.get("tick_marks") for f in payload["figures"]}
    none = {"major": "none", "minor": "none"}
    assert seen[4] == {"x": none, "y": {"major": "in", "minor": "none"}}
    assert seen[5] == {"x": none, "y": none}
    assert seen[6] == {"x": none, "y": none}


@pytest.mark.realdata
def test_xmcd_inward_ticks_read_5_on_both_axes() -> None:
    """XMCD: ``layer.x.ticks`` and ``layer.y.ticks`` read 5 (major and minor in) on 67 layers."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XMCD.opj"))
    if not hits:
        pytest.skip("XMCD not in the corpus")
    payload, _ = _import_with_books(hits[0])
    inward = {"major": "in", "minor": "in"}
    n = sum(1 for f in payload["figures"] if f.get("tick_marks") == {"x": inward, "y": inward})
    assert n == 67


def test_the_axis_lines_of_a_layer_are_read_from_the_same_records() -> None:
    recs = _records(5, 5)
    for i in (3, 9):  # the bottom and the left line drawn, the top and the right one not
        recs[i] = recs[i][:38] + b"\x40" + recs[i][39:]
    for i in (5, 11):
        recs[i] = recs[i][:38] + b"\x00" + recs[i][39:]
    blocks = [(385, b"\0" * 385), *((519, r) for r in recs)]
    look = opj_axis_look(blocks, 0, len(blocks), b"\0" * 385)
    assert look["axis_sides"] == ["bottom", "left"]


@pytest.mark.realdata
def test_an_opj_layer_draws_the_sides_origin_reports() -> None:
    """The ``.opj`` pages of the read-back that draw fewer than four lines: 125 of 125 equal
    (F-1527). Pinned here: every side list of the corpus is a proper part of the four."""
    from quantized.io.origin_project.figures import extract_figures

    if not sorted(origin_corpus_dir().rglob("XMCD.opj")):
        pytest.skip("XMCD not in the corpus")
    n = 0
    for path in sorted(origin_corpus_dir().rglob("*.opj")):
        if "generated" in path.parts:
            continue
        try:
            figs = extract_figures(path.read_bytes())
        except (ValueError, IndexError):
            continue
        for f in figs:
            if (sides := f.get("axis_sides")) is not None:
                assert set(sides) < {"bottom", "top", "left", "right"}
                n += 1
    assert n >= 100
