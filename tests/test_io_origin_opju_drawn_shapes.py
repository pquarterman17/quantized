"""Drawn ``Line*`` / ``Arrow*`` / ``Rect*`` / ``Circle*`` objects of ``.opju`` pages (F-410..).

Synthetic packed objects lock the reader, the strict lengths and every refusal; the ``realdata``
test replays the whole import against Origin's own boxes (``page_size_oracle/page_size.json``,
local only)."""

from __future__ import annotations

import collections
import json
import math
import os
import re
import struct
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_drawn_shapes import drawn_shapes, ocolor
from quantized.io.origin_project.opju_shape_records import box_body, line_body, shape_objects

AXES = (0.0, 100.0, 0.0, 10.0)  # x_from, x_to, y_from, y_to
FRAME = (1000, 500, 5400, 4000)
GEOM = (AXES, False, False, FRAME)
PAGE = (6432, 4923)


def _pack(data: bytes) -> bytes:
    """Run-length tokens of ``data`` (``opju_blocks.rle_expand``'s grammar)."""
    out = bytearray()
    i = 0
    while i < len(data):
        z = 0
        while i + z < len(data) and data[i + z] == 0 and z < 66:
            z += 1
        if z >= 3:
            out.append(0x80 | (z - 3))
            i += z
            continue
        j = i
        while j < len(data) and j - i < 127 and not (data[j : j + 3] == b"\x00\x00\x00"):
            j += 1
        j = max(j, i + 1)
        out += bytes([j - i]) + data[i:j]
        i = j
    return bytes(out)


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        c = n & 0x7F
        n >>= 7
        out.append(c | (0x80 if n else 0))
        if not n:
            return bytes(out)


def _block(data: bytes) -> bytes:
    tokens = _pack(data)
    return b"\x80" + _varint(len(tokens)) + tokens


def _header(
    name: str, kind: int, attach: int, colour: int = 0, *, size: int = 138, box=(0, 0, 10, 10)
) -> bytes:
    e = bytearray(size)
    e[2] = kind
    struct.pack_into("<4h", e, 3, *box)
    e[40] = attach
    e[70 : 70 + len(name)] = name.encode()
    struct.pack_into("<I", e, 107, colour)
    return bytes(e)


def _line_body(
    xs: tuple[float, float],
    ys: tuple[float, float],
    *,
    style: int = 0,
    width: float = 1.0,
    hs: int = 0,
    he: int = 0,
    n: int = 2,
    size: int = 120,
) -> bytes:
    e = bytearray(size)
    e[0] = n
    e[18] = style
    struct.pack_into("<H", e, 19, round(width * 500))
    struct.pack_into("<2d", e, 32, *xs)
    struct.pack_into("<2d", e, 64, *ys)
    e[96], e[108] = hs, he
    return bytes(e)


def _box_body(
    left: float, top: float, w: float, h: float, *, fill: int = 0xFFFFFFFC, border: float = 1.0
) -> bytes:
    e = bytearray(130)
    struct.pack_into("<H", e, 5, round(border * 500))
    struct.pack_into("<4d", e, 10, left, top, w, h)
    struct.pack_into("<I", e, 66, fill)
    return bytes(e)


def _obj(header: bytes, body: bytes) -> bytes:
    return b"\x00" * 4 + _block(header) + b"\x01\x01\x01" + _block(body) + b"\x00" * 8


def _line(name: str, xs, ys, attach: int = 2, **kw: Any) -> bytes:
    colour = kw.pop("colour", 0)
    return _obj(_header(name, 0x22, attach, colour), _line_body(xs, ys, **kw))


def _box(name: str, attach: int, quad, **kw: Any) -> bytes:
    colour = kw.pop("colour", 0)
    kind = 0x21 if name.startswith("Rect") else 0x31
    return _obj(_header(name, kind, attach, colour), _box_body(*quad, **kw))


def _read(*objs: bytes, geometry: Any = GEOM, page: tuple[int, int] | None = PAGE) -> Any:
    b = b"".join(objs)
    return drawn_shapes(b, 0, len(b), geometry, page)


def _pts(s: dict[str, Any]) -> tuple[float, float, float, float]:
    return (s["x1"], s["y1"], s["x2"], s["y2"])


# ---- the reader ---------------------------------------------------------------------------------


def test_the_reader_unpacks_header_and_body_at_fixed_offsets() -> None:
    o = _obj(
        _header("Line3", 0x22, 2, 0x010000EF, box=(-5, 7, 90, 120)),
        _line_body((1.0, 2.0), (3.0, 4.0), style=5, width=1.5, he=1),
    )
    (got,) = shape_objects(o, 0, len(o))
    assert (got.name, got.type, got.attach, got.box, got.colour) == (
        "Line3",
        0x22,
        2,
        (-5, 7, 90, 120),
        0x010000EF,
    )
    body = line_body(got.body)
    assert body is not None
    assert (body.xs, body.ys, body.style, body.width, body.head_start, body.head_end) == (
        (1.0, 2.0),
        (3.0, 4.0),
        5,
        1.5,
        0,
        1,
    )


def test_every_header_length_reads_and_others_do_not() -> None:
    for size in (133, 137, 138, 159, 161):
        o = _obj(_header("Line", 0x22, 1, size=size), _line_body((0.0, 1.0), (0.0, 1.0)))
        assert [x.attach for x in shape_objects(o, 0, len(o))] == [1]
    for size in (132, 140, 160):
        o = _obj(_header("Line", 0x22, 1, size=size), _line_body((0.0, 1.0), (0.0, 1.0)))
        assert shape_objects(o, 0, len(o)) == []


def test_a_body_of_another_length_or_a_curve_reads_nothing() -> None:
    o = _obj(_header("Line", 0x22, 2), _line_body((0.0, 1.0), (0.0, 1.0), size=119))
    assert shape_objects(o, 0, len(o)) == []
    o = _obj(_header("Rect", 0x21, 0), _box_body(0.1, 0.1, 0.2, 0.2)[:-1])
    assert shape_objects(o, 0, len(o)) == []
    curve = _line_body((0.0, 1.0), (0.0, 1.0), n=4)
    assert line_body(curve) is None
    assert box_body(_box_body(0.1, 0.1, 0.0, 0.2)) is None  # no width


def test_the_name_and_an_unpackable_block_are_strict() -> None:
    o = _obj(_header("Line", 0x22, 2), _line_body((0.0, 1.0), (0.0, 1.0)))
    broken = o.replace(b"\x80", b"\x7f", 1)
    assert shape_objects(broken, 0, len(broken)) == []
    nameless = _obj(_header("", 0x22, 2), _line_body((0.0, 1.0), (0.0, 1.0)))
    assert shape_objects(nameless, 0, len(nameless)) == []


def test_ocolor_reads_a_palette_index_and_a_direct_colour() -> None:
    assert ocolor(0x010000EF) == "#EF0000"
    assert ocolor(1) is not None and ocolor(1) != ocolor(0)
    assert ocolor(0xFFFFFFFC) is None


# ---- direction, heads, style -------------------------------------------------------------------


def test_a_sloped_line_keeps_the_diagonal_the_file_states() -> None:
    for xs, ys in (
        ((10.0, 60.0), (2.0, 8.0)),
        ((10.0, 60.0), (8.0, 2.0)),
        ((60.0, 10.0), (2.0, 8.0)),
    ):
        shapes, refused = _read(_line("Line", xs, ys))
        assert refused == {} and shapes[0]["kind"] == "line"
        assert _pts(shapes[0]) == pytest.approx((xs[0], ys[0], xs[1], ys[1]), abs=1e-3)


def test_an_arrow_has_its_head_at_the_end_the_file_says() -> None:
    at_end, _ = _read(_line("Arrow", (10.0, 60.0), (2.0, 8.0), he=1))
    assert at_end[0]["kind"] == "arrow" and _pts(at_end[0]) == pytest.approx(
        (10.0, 2.0, 60.0, 8.0), abs=1e-3
    )
    at_start, _ = _read(_line("Arrow", (10.0, 60.0), (2.0, 8.0), hs=2))
    assert at_start[0]["kind"] == "arrow" and _pts(at_start[0]) == pytest.approx(
        (60.0, 8.0, 10.0, 2.0), abs=1e-3
    )
    both, refused = _read(_line("Arrow", (10.0, 60.0), (2.0, 8.0), hs=1, he=1))
    assert refused == {} and both[0]["kind"] == "arrow" and both[0]["head"] == "both"
    # the points as the file has them
    assert _pts(both[0]) == pytest.approx((10.0, 2.0, 60.0, 8.0), abs=1e-3)
    assert "head" not in at_end[0] and "head" not in at_start[0]
    none, _ = _read(_line("Arrow", (10.0, 60.0), (2.0, 8.0)))
    assert none[0]["kind"] == "line"


def test_an_unknown_head_type_leaves_a_plain_line() -> None:
    o = _line("Line", (10.0, 60.0), (2.0, 8.0), hs=4, he=4)
    shapes, refused = _read(o)
    assert refused == {} and shapes[0]["kind"] == "line" and "head" not in shapes[0]
    assert "look" not in shapes[0]
    assert _pts(shapes[0]) == pytest.approx((10.0, 2.0, 60.0, 8.0), abs=1e-3)


@pytest.mark.parametrize(
    ("heads", "hd", "pts"),
    [
        ((7, 7), "se", (10.0, 2.0, 60.0, 8.0)),
        ((0, 7), "e", (10.0, 2.0, 60.0, 8.0)),
        ((7, 0), "e", (60.0, 8.0, 10.0, 2.0)),  # the bar at the start: the points swap
    ],
)
def test_bar_ends_make_a_line_with_the_bar_head_shape(
    heads: tuple[int, int], hd: str, pts: tuple[float, ...]
) -> None:
    # 7 is a cross bar in Origin's picture (the dimension lines of a bar chart): F-760
    shapes, refused = _read(_line("Line", (10.0, 60.0), (2.0, 8.0), hs=heads[0], he=heads[1]))
    assert refused == {} and shapes[0]["kind"] == "line" and "head" not in shapes[0]
    assert shapes[0]["look"] == {"hd": hd, "hk": "bar"}
    assert _pts(shapes[0]) == pytest.approx(pts, abs=1e-3)


def test_a_bar_whose_end_is_cut_off_by_the_frame_is_refused() -> None:
    shapes, refused = _read(_line("Line", (10.0, 600.0), (2.0, 8.0), hs=0, he=7))
    assert shapes == [] and refused == {"head_outside": 1}


def test_a_bar_end_beside_an_arrowhead_keeps_the_one_arrowhead() -> None:
    shapes, _ = _read(_line("Arrow", (10.0, 60.0), (2.0, 8.0), hs=3, he=7))
    assert shapes[0]["kind"] == "arrow" and "head" not in shapes[0]
    # the head is at the last point
    assert _pts(shapes[0]) == pytest.approx((60.0, 8.0, 10.0, 2.0), abs=1e-3)


def _curve(xs: tuple[float, ...], ys: tuple[float, ...], **kw: Any) -> bytes:
    body = bytearray(_line_body(xs[:2], ys[:2], n=4, **kw))
    struct.pack_into("<4d", body, 32, *xs)
    struct.pack_into("<4d", body, 64, *ys)
    return _obj(_header("Arrow", 0x22, 2), bytes(body))


def test_a_curved_arrow_is_the_bezier_of_its_four_points() -> None:
    """F-1006: points 1 and 4 are the ends, 2 and 3 the control points (Origin's own picture of
    Figure_19 lies on that curve, not on a spline through the four)."""
    xs, ys = (10.0, 12.0, 30.0, 40.0), (8.0, 1.0, 1.0, 2.0)
    shapes, refused = _read(_curve(xs, ys, he=3))
    assert refused == {}
    (s,) = shapes
    assert s["kind"] == "curve" and s["look"] == {"hd": "e"}
    pts = s["pts"]
    assert len(pts) == 24 and pts[0] == pytest.approx([10.0, 8.0])
    assert pts[-1] == pytest.approx([40.0, 2.0])
    t = 11 / 23  # a sample off the ends: x(t) of the cubic Bezier
    u = 1 - t
    want = u**3 * xs[0] + 3 * u * u * t * xs[1] + 3 * u * t * t * xs[2] + t**3 * xs[3]
    assert pts[11][0] == pytest.approx(want)
    assert (s["x1"], s["y1"], s["x2"], s["y2"]) == pytest.approx((10.0, 8.0, 40.0, 2.0))


def test_a_curved_arrow_with_heads_at_both_ends_says_so_and_one_without_head_says_none() -> None:
    xs, ys = (10.0, 12.0, 30.0, 40.0), (8.0, 1.0, 1.0, 2.0)
    assert _read(_curve(xs, ys, hs=1, he=1))[0][0]["look"] == {"hd": "se"}
    assert "look" not in _read(_curve(xs, ys))[0][0]


def test_a_curved_arrow_that_leaves_the_frame_is_refused() -> None:
    xs, ys = (10.0, 12.0, 30.0, 140.0), (8.0, 1.0, 1.0, 2.0)
    assert _read(_curve(xs, ys, he=3)) == ([], {"head_outside": 1})
    assert _read(_curve(xs, ys)) == ([], {"outside": 1})


def test_a_line_object_of_three_points_is_still_refused_as_a_curve() -> None:
    o = _obj(_header("Arrow", 0x22, 2), _line_body((1.0, 2.0), (1.0, 2.0), n=3, he=1))
    assert _read(o) == ([], {"curve": 1})


def test_colour_width_and_dash_are_the_files() -> None:
    shapes, _ = _read(
        _line("Line", (10.0, 60.0), (2.0, 8.0), style=5, width=2.0, colour=0x010000EF)
    )
    assert (
        shapes[0]["stroke"] == "#EF0000" and shapes[0]["width"] == 2.0 and shapes[0]["dash"] is True
    )
    solid, _ = _read(_line("Line", (10.0, 60.0), (2.0, 8.0), style=0, width=0.5))
    assert "dash" not in solid[0] and solid[0]["width"] == 0.5


# ---- attach modes ----------------------------------------------------------------------------


def test_layer_fractions_go_through_the_axes_y_from_the_top() -> None:
    shapes, _ = _read(_line("Line", (0.25, 0.25), (0.0, 1.0), attach=0))
    assert shapes[0]["x1"] == pytest.approx(25.0, abs=1e-3)
    assert shapes[0]["y1"] == pytest.approx(10.0, abs=1e-3) and shapes[0]["y2"] == pytest.approx(
        0.0, abs=1e-3
    )


def test_a_log_axis_takes_the_fraction_of_the_decade_span() -> None:
    geom = ((1.0, 1000.0, 1.0, 100.0), True, True, FRAME)
    shapes, _ = _read(_line("Line", (0.5, 0.5), (1.0, 0.0), attach=0), geometry=geom)
    assert shapes[0]["x1"] == pytest.approx(10**1.5)
    assert shapes[0]["y1"] == pytest.approx(1.0, abs=1e-3) and shapes[0]["y2"] == pytest.approx(
        100.0, abs=1e-3
    )


def test_a_page_fraction_goes_through_the_page_and_the_frame() -> None:
    px = 3200.0 / PAGE[0]
    shapes, _ = _read(_line("Line", (px, px), (500 / PAGE[1], 4000 / PAGE[1]), attach=1))
    assert shapes[0]["x1"] == pytest.approx(50.0, abs=1e-3)
    assert shapes[0]["y1"] == pytest.approx(10.0, abs=1e-3) and shapes[0]["y2"] == pytest.approx(
        0.0, abs=1e-3
    )
    assert _read(_line("Line", (px, px), (0.2, 0.4), attach=1), page=None)[1] == {"page": 1}


def test_a_reversed_axis_keeps_the_points_where_the_data_says() -> None:
    geom = ((100.0, 0.0, 10.0, 0.0), False, False, FRAME)
    shapes, _ = _read(_line("Line", (20.0, 80.0), (2.0, 8.0)), geometry=geom)
    assert _pts(shapes[0]) == pytest.approx((20.0, 2.0, 80.0, 8.0), abs=1e-3)


# ---- the frame ------------------------------------------------------------------------------


def test_a_line_is_cut_to_the_frame_keeping_its_direction() -> None:
    shapes, _ = _read(_line("Line", (50.0, 50.0), (30.0, -5.0)))
    assert _pts(shapes[0]) == pytest.approx((50.0, 10.0, 50.0, 0.0), abs=1e-3)
    sloped, _ = _read(_line("Line", (-100.0, 100.0), (0.0, 10.0)))
    assert sloped[0]["x1"] == pytest.approx(0.0, abs=1e-3) and sloped[0]["x2"] == pytest.approx(
        100.0, abs=1e-3
    )
    assert sloped[0]["y1"] == pytest.approx(5.0, abs=1e-3) and sloped[0]["y2"] == pytest.approx(
        10.0, abs=1e-3
    )


def test_an_arrow_keeps_its_head_inside_the_frame_or_is_refused() -> None:
    # the tail starts outside, the head points into the plot: cut at the frame, head intact
    inside, _ = _read(_line("Arrow", (-50.0, 40.0), (5.0, 5.0), he=1))
    assert inside[0]["kind"] == "arrow" and inside[0]["x1"] == pytest.approx(0.0, abs=1e-3)
    assert inside[0]["x2"] == pytest.approx(40.0, abs=1e-3)
    # the head would be cut off: no longer an arrow
    cut, refused = _read(_line("Arrow", (40.0, 150.0), (5.0, 5.0), he=1))
    assert cut == [] and refused == {"head_outside": 1}
    # a head at the start is cut when the start is outside
    start, refused = _read(_line("Arrow", (-50.0, 40.0), (5.0, 5.0), hs=1))
    assert start == [] and refused == {"head_outside": 1}
    # two heads: neither may be cut off
    for xs in ((-50.0, 50.0), (50.0, -50.0)):
        two, refused = _read(_line("Arrow", xs, (5.0, 5.0), hs=1, he=1))
        assert two == [] and refused == {"head_outside": 1}


def test_an_object_wholly_past_the_frame_is_refused() -> None:
    assert _read(_line("Line", (150.0, 190.0), (5.0, 5.0))) == ([], {"outside": 1})
    assert _read(_line("Line", (20.0, 80.0), (12.0, 12.0))) == ([], {"outside": 1})
    assert _read(_box("Rect", 0, (1.2, 0.1, 0.2, 0.2))) == ([], {"outside": 1})


# ---- boxes ---------------------------------------------------------------------------------


def test_a_rect_is_its_fractions_with_fill_border_and_colour() -> None:
    shapes, _ = _read(
        _box("Rect", 0, (0.1, 0.2, 0.3, 0.4), fill=0x01FF8000, border=2.0, colour=0x01000000)
    )
    s = shapes[0]
    assert s["kind"] == "rect" and s["opacity"] == 1.0 and s["width"] == 2.0
    assert (s["x1"], s["x2"]) == (pytest.approx(10.0, abs=1e-3), pytest.approx(40.0, abs=1e-3))
    assert (s["y1"], s["y2"]) == (
        pytest.approx(8.0, abs=1e-3),
        pytest.approx(4.0, abs=1e-3),
    )  # y from the top
    assert s["fill"] == ocolor(0x01FF8000)


def test_no_fill_is_a_clear_fill_and_an_ellipse_is_drawn_whole_only() -> None:
    shapes, _ = _read(_box("Circle", 0, (0.1, 0.1, 0.2, 0.2)))
    assert shapes[0]["kind"] == "ellipse" and shapes[0]["fill"] == "#00000000"
    assert _read(_box("Circle", 0, (0.9, 0.1, 0.3, 0.2))) == ([], {"ellipse_cut": 1})
    part, _ = _read(_box("Rect", 0, (0.9, 0.1, 0.3, 0.2)))
    assert part[0]["x2"] == pytest.approx(100.0, abs=1e-3)  # a rectangle is cut to the frame


def test_a_page_rect_goes_through_the_page() -> None:
    q = (1000 / PAGE[0], 500 / PAGE[1], 2200 / PAGE[0], 1750 / PAGE[1])
    shapes, _ = _read(_box("Rect", 1, q))
    assert (shapes[0]["x1"], shapes[0]["x2"]) == (
        pytest.approx(0.0, abs=1e-3),
        pytest.approx(50.0, abs=1e-3),
    )
    assert (shapes[0]["y1"], shapes[0]["y2"]) == (
        pytest.approx(10.0, abs=1e-3),
        pytest.approx(5.0, abs=1e-3),
    )


# ---- what is skipped -------------------------------------------------------------------------


def test_a_hidden_object_and_a_repeated_name_and_no_axes_draw_nothing() -> None:
    one = _line("Line", (10.0, 60.0), (2.0, 8.0))
    for flag in (0x12, 0x32):  # bit 10 of byte 40 = hidden; 02 and 22 are shown
        hidden = _obj(_header("Line", 0x22, flag), _line_body((10.0, 60.0), (2.0, 8.0)))
        assert _read(hidden) == ([], {})
    for flag in (0x02, 0x22):
        shown = _obj(_header("Line", 0x22, flag), _line_body((10.0, 60.0), (2.0, 8.0)))
        assert len(_read(shown)[0]) == 1
    cover = _obj(_header("Rect", 0x31, 0x10), _box_body(0.0, 0.0, 1.0, 1.0, fill=0x14))
    assert _read(cover) == ([], {})  # the gadget region that hid a whole plot (Mott_Schottky)
    assert _read(one, one) == ([], {"ambiguous": 2})
    assert _read(one, geometry=None) == ([], {"axes": 1})
    other = _line("Polyline", (10.0, 60.0), (2.0, 8.0))
    assert _read(other) == ([], {})


def test_the_figure_keys_are_named() -> None:
    assert figures_opju.SHAPES_KEY == "drawn_shapes"
    assert figures_opju.REFUSED_KEY == "drawn_shapes_refused"


# ---- the whole import against Origin's own boxes (local corpus only) -----------------------------

_ORACLE = (
    Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35", Path.home() / "origin_specimens_w35"))
    / "page_size_oracle"
    / "page_size.json"
)


def _px(fg: dict[str, Any], x: float, y: float) -> tuple[float, float]:
    fr = fg["frame"]

    def t(v: float, lo: float, hi: float, log: bool) -> float:
        if log:
            v, lo, hi = math.log10(v), math.log10(lo), math.log10(hi)
        return (v - lo) / (hi - lo)

    return (
        fr["left"] + t(x, fg["x_from"], fg["x_to"], fg["x_log"]) * (fr["right"] - fr["left"]),
        fr["top"] + t(y, fg["y_to"], fg["y_from"], fg["y_log"]) * (fr["bottom"] - fr["top"]),
    )


@pytest.mark.realdata
def test_realdata_every_drawn_object_lies_inside_origins_box() -> None:
    corpus = origin_corpus_dir()
    if corpus is None or not _ORACLE.is_file():
        pytest.skip("needs the local Origin corpus and the page_size oracle")
    oracle = json.loads(_ORACLE.read_text(encoding="utf-8"))
    judged: collections.Counter[tuple[str, str]] = collections.Counter()
    wrong: list[str] = []
    for key, rec in oracle.items():
        path = corpus / key
        if key == "_meta" or rec.get("status") != "ok" or not path.is_file():
            continue
        figs = figures_opju.extract_figures_opju(path.read_bytes())
        by_layer: dict[tuple[str, int], list[dict[str, Any]]] = collections.defaultdict(list)
        for fg in figs:
            by_layer[(fg["name"], fg["layer"])].append(fg)
        names = collections.Counter(pg["name"] for pg in rec["pages"])
        for pg in rec["pages"]:
            for lay in pg.get("layers", []):
                cand = by_layer.get((pg["name"], lay["index"] + 1), [])
                if len(cand) != 1 or names[pg["name"]] != 1 or not cand[0].get("frame"):
                    continue
                fg = cand[0]
                for obj in lay.get("objects", []):
                    hit = [s for s in fg.get("drawn_shapes", []) if s["name"] == obj["name"]]
                    if len(hit) != 1 or not re.fullmatch(
                        r"(Line|Arrow|Rect|Circle)\d*", obj["name"]
                    ):
                        continue
                    s = hit[0]
                    a, c = _px(fg, s["x1"], s["y1"]), _px(fg, s["x2"], s["y2"])
                    box = (min(a[0], c[0]), min(a[1], c[1]), max(a[0], c[0]), max(a[1], c[1]))
                    d = (
                        obj["left"] - box[0],
                        obj["top"] - box[1],
                        obj["left"] + obj["width"] - box[2],
                        obj["top"] + obj["height"] - box[3],
                    )
                    # Origin's box holds the drawn part (plus its margin and head); never less
                    ok = max(d[0], d[1]) <= 3.5 and min(d[2], d[3]) >= -3.5
                    judged[(s["kind"], "equal" if ok else "wrong")] += 1
                    if not ok:
                        wrong.append(f"{key}:{pg['name']}:{obj['name']}")
    # the layers of SOP_meas whose decoded frame disagrees with Origin's are the known exception
    assert all("SOP_meas" in w for w in wrong), wrong
    assert judged[("line", "equal")] >= 250 and judged[("arrow", "equal")] >= 50, judged


@pytest.mark.realdata
def test_realdata_the_dimension_lines_of_a_bar_chart_have_cross_bars() -> None:
    """F-760: gubing's dimension lines: bars at both ends of one, at the right end of the other."""
    from origin_corpus import has_project
    from quantized.io.origin_project import read_origin_project_all
    from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity

    path = (
        origin_corpus_dir()
        / "public"
        / "shawxgf_APFD-in-RAS-affect-tilapia-s-growth"
        / "生化指标非线性.opju"
    )
    if not has_project(path):
        pytest.skip("tilapia project not in the local corpus")
    raw = path.read_bytes()
    primary, books = read_origin_project_all(path, raw=raw)
    figs, _ = origin_figures_and_fidelity(raw, ".opju", books, primary=primary)
    page = next(f for f in figs if f["name"] == "gubing")
    looks = sorted(json.dumps(s.get("look"), sort_keys=True) for s in page["drawn_shapes"])
    assert looks == sorted(
        [
            json.dumps({"hd": "se", "hk": "bar"}, sort_keys=True),
            json.dumps({"hd": "e", "hk": "bar"}, sort_keys=True),
        ]
    )
    assert all(s["kind"] == "line" for s in page["drawn_shapes"])
