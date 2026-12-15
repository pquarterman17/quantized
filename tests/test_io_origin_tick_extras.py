"""The opposite side's tick marks and the minor tick count of a layer (F-1110, F-1111)."""

from __future__ import annotations

import struct

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.opj_tick_marks import opj_tick_extras
from quantized.io.origin_project.opju_layer_record import authenticated_record
from quantized.io.origin_project.opju_tick_labels import axis_flags
from quantized.io.origin_project.tick_extras import tick_extras_of_records


def _records(
    x: int = 10,
    y: int = 10,
    x2: int = 5,
    y2: int = 5,
    *,
    top: bool = False,
    right: bool = False,
    shown: int = 0x80,
) -> list[bytes]:
    """Twelve 519-byte axis records: styles (the high nibble of byte 37) of the bottom / left axis
    (records 3, 9) and the top / right axis (5, 11); ``top`` / ``right`` set their shown bit."""
    out = [bytearray(519) for _ in range(12)]
    for rec in out:
        rec[6] = 0x0B
    for i in (2, 4, 8, 10):
        out[i][15:17] = b"\xf7\xff"
    for idx, style in ((3, x), (9, y), (5, x2), (11, y2)):
        out[idx][37] = style << 4
    out[3][38] = out[9][38] = 0x40
    if top:
        out[5][38] = shown
    if right:
        out[11][38] = shown
    return [bytes(r) for r in out]


def _layer(x_minor: int = 1, y_minor: int = 1, x_code: int = 0, y_code: int = 0) -> bytes:
    buf = bytearray(100)
    buf[0:4] = b"\x00\x00\x1f\x00"
    for off, vals in ((15, (0.0, 10.0, 2.0)), (58, (0.0, 5.0, 1.0))):
        for i, v in enumerate(vals):
            struct.pack_into("<d", buf, off + 8 * i, v)
    buf[55], buf[56], buf[98], buf[99] = x_minor, x_code, y_minor, y_code
    return bytes(buf)


def _sparse(buf: bytes) -> bytes:
    """``buf`` as the ``.opju``'s sparse literal chunks (the anchor chunk first)."""
    out = bytearray(b"\x03" + buf[0:3])
    rest = buf[3:]
    for i in range(0, len(rest), 0x7F):
        piece = rest[i : i + 0x7F]
        out += bytes([len(piece)]) + piece
    return bytes(out)


def test_a_shown_opposite_side_says_ticks_only_when_they_are_the_primary_look() -> None:
    same = tick_extras_of_records(_records(x=5, y=10, x2=5, y2=10, top=True, right=True))
    assert same == {"tick_sides": {"x": {"ticks": True}, "y": {"ticks": True}}}
    frame = tick_extras_of_records(_records(top=True, right=True, x2=0, y2=0))
    assert frame == {"tick_sides": {"x": {"ticks": False}, "y": {"ticks": False}}}
    other = tick_extras_of_records(_records(x=10, x2=5, top=True))  # in vs out: the line only
    assert other == {"tick_sides": {"x": {}}}


def test_both_shown_flags_count_and_a_hidden_side_says_nothing() -> None:
    old = tick_extras_of_records(_records(x=5, x2=5, top=True, shown=0x40))  # an .opj
    assert old == {"tick_sides": {"x": {"ticks": True}}}
    assert tick_extras_of_records(_records()) == {}  # not shown (showAxes bit 2 clear)
    assert tick_extras_of_records(_records(top=True, x=3, x2=3)) == {"tick_sides": {"x": {}}}


def test_a_layer_that_is_not_the_twelve_plain_records_claims_nothing() -> None:
    recs = _records(top=True)
    assert tick_extras_of_records(recs[:11], _layer()) == {}
    broken = list(recs)
    broken[4] = bytes(519)  # no f7 ff
    assert tick_extras_of_records(broken, _layer()) == {}


def test_the_minor_count_of_a_linear_axis_that_draws_minors() -> None:
    got = tick_extras_of_records(_records(x=10, y=5), _layer(3, 4))
    assert got == {"minor_ticks": {"x": 3, "y": 4}}


def test_no_minor_count_without_minor_ticks_a_log_axis_or_a_zero() -> None:
    assert tick_extras_of_records(_records(x=2, y=1), _layer(3, 4)) == {}  # major ticks only
    assert tick_extras_of_records(_records(x=10, y=10), _layer(8, 0, x_code=1)) == {}  # x log, y 0
    assert tick_extras_of_records(_records(), None) == {}
    assert tick_extras_of_records(_records(x=15, y=15), _layer(0, 2)) == {"minor_ticks": {"y": 2}}


def test_the_opj_wrapper_reads_the_layer_block_and_its_records() -> None:
    blocks = [(519, r) for r in _records(top=True, x2=1)]
    got = opj_tick_extras(blocks, 0, len(blocks), _layer(2, 1))
    assert got == {"tick_sides": {"x": {}}, "minor_ticks": {"x": 2, "y": 1}}


def test_an_opju_layer_record_authenticates_whatever_its_scale_bytes() -> None:
    raw = _layer(4, 5)
    stream = b"\xaa" * 7 + _sparse(raw)
    assert authenticated_record(stream, 7) == raw
    junk = bytearray(raw)
    junk[23:31] = struct.pack("<d", float("nan"))
    assert authenticated_record(b"\xaa" * 7 + _sparse(bytes(junk)), 7) is None
    assert authenticated_record(stream, 6) is None
    assert axis_flags(b"", 4, 4) == {}


@pytest.mark.realdata
def test_xmcd_graph_t10668all_draws_minor_ticks_and_its_inward_box() -> None:
    """Origin 2026b COM: XMCD GraphT10668all has ``layer.x.minorTicks`` 3 and ``layer.y.minorTicks``
    4 on layer 1, ticks style 5 on both axes (major and minor in)."""
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XMCD.opj"))
    if not hits:
        pytest.skip("XMCD not in the corpus")
    payload, _ = _import_with_books(hits[0])
    figs = payload["figures"]
    layer1 = next(f for f in figs if f["name"] == "GraphT10668all" and f["layer"] == 1)
    assert layer1["minor_ticks"] == {"x": 3, "y": 4}
    assert layer1["tick_sides"] == {"x": {"ticks": True}, "y": {"ticks": True}}


def _figure(project: str, page: str, layer: int) -> dict[str, object]:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().glob(project))
    if not hits:
        pytest.skip(f"{project} not in the corpus")
    payload, _ = _import_with_books(hits[0])
    return next(f for f in payload["figures"] if f["name"] == page and f["layer"] == layer)


@pytest.mark.realdata
def test_moke_frames_and_the_pair_whose_x_top_ticks_are_another_look() -> None:
    """Origin 2026b COM: Moke Graph3 has ``showAxes`` 3 on both axes and ``x2.ticks`` /
    ``y2.ticks`` 0 (a frame with no ticks on the opposite sides); Graph4 layer 1 shows the top
    with style 5 against the bottom's 10 (the line only), layer 2 shows the right with style 10,
    the look of its left axis (ticks)."""
    frame = _figure("Moke.opj", "Graph3", 1)
    assert frame["tick_sides"] == {"x": {"ticks": False}, "y": {"ticks": False}}
    assert _figure("Moke.opj", "Graph4", 1)["tick_sides"] == {"x": {}}
    assert _figure("Moke.opj", "Graph4", 2)["tick_sides"] == {"x": {}, "y": {"ticks": True}}
    assert "tick_sides" not in _figure("Moke.opj", "Graph2", 1)  # showAxes 1: nothing opposite


@pytest.mark.realdata
def test_a_log_axis_has_no_minor_count_and_a_linear_one_has_origins() -> None:
    """Origin 2026b COM, Fixed Lambdas SI Graph6: ``layer.x.minorTicks`` 8 on a log X (not
    claimed: the app draws a log axis' minors itself), ``layer.y.minorTicks`` 1 on the linear Y."""
    assert _figure("Fixed Lambdas SI.opju", "Graph6", 1)["minor_ticks"] == {"y": 1}
