"""Drawn ``Line*`` objects of ``.opju`` pages (ledger F-410 to F-415).

Synthetic records lock the field forms and every refusal; the ``realdata`` test replays the whole
import against Origin's own boxes (``page_size_oracle/page_size.json``, local only) and fails on any
drawn line that is not where Origin's box says.
"""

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
from quantized.io.origin_project.opju_drawn_shapes import drawn_shapes
from quantized.io.origin_project.opju_shape_records import box_record, line_record

AXES = (0.0, 100.0, 0.0, 10.0)
FRAME = (1000, 500, 5400, 4000)
GEOM = (AXES, False, False, FRAME)
MARK = bytes.fromhex("91 06 c4 09 00 00 88 13 83 08 c4 09 00 00 88 13")


def _pair(tag: int, a: float, b: float) -> bytes:
    return bytes([tag, 0x10]) + struct.pack("<dd", a, b)


def _short(tag: int, v: float, n: int) -> bytes:
    raw = struct.pack("<d", v)
    assert raw[: 8 - n] == bytes(8 - n), "value must have a short mantissa"
    return bytes([tag, n]) + raw[8 - n :]


def _obj(name: str, fields: bytes, *, hidden: bool = False, marker: bytes = MARK) -> bytes:
    head = bytes([0x8A, 0x01, 0x10, 0x83, len(name)]) + name.encode()
    rect = b"\x88\x00\x2c\x00\x00" + bytes([0x10 if hidden else 0x20]) + b"\x01"
    return (
        b"\x00" * 4
        + rect
        + b"\x00" * 6
        + head
        + b"\x9a\x02\x79\x05\x85\x01\x28\xaa\x00\x80\x33\x01\x02\x8e\x03\x05\xdc\x05"
        + b"\x82\x01\x01"
        + fields
        + marker
        + b"\x00" * 24
    )


def _read(*objs: bytes, geometry: Any = GEOM, page: tuple[int, int] | None = (6432, 4923)) -> Any:
    b = b"".join(objs)
    return drawn_shapes(b, 0, len(b), geometry, page)


def test_a_data_pair_form_vertical_line_is_drawn_in_data_units() -> None:
    shapes, refused = _read(_obj("Line", _pair(0x82, 40.0, 40.0) + _pair(0x8D, 2.0, 8.0)))
    assert refused == {}
    assert shapes == [
        {"kind": "line", "name": "Line", "x1": 40.0, "y1": 2.0, "x2": 40.0, "y2": 8.0}
    ]


def test_the_record_reads_the_three_field_forms() -> None:
    pair = _obj("Line", _pair(0x82, 5.0, 7.0) + _pair(0x8D, 1.5, 1.5))
    short = _obj("Line", _short(0x87, 2.5, 3) + _short(0x82, 80.0, 3) + _pair(0x8D, 4.0, 4.0))
    blob = _obj(
        "Line", _short(0x8F, 100.0, 3)[:2] + struct.pack("<d", 100.0)[5:] + _pair(0x8D, 3.0, 3.0)
    )
    a = line_record(pair, pair.index(b"Line") - 5, 4)
    b = line_record(short, short.index(b"Line") - 5, 4)
    c = line_record(blob, blob.index(b"Line") - 5, 4)
    assert (a.form, a.attach, a.x1, a.x2) == ("pair", 2, 5.0, 7.0)  # type: ignore[union-attr]
    assert (b.form, b.attach, b.x1, b.x2) == ("short", 2, 2.5, 80.0)  # type: ignore[union-attr]
    assert (c.form, c.attach, c.x1, c.x2) == ("blob", 2, 0.0, 100.0)  # type: ignore[union-attr]


def test_a_file_with_another_default_size_marker_reads_the_same() -> None:
    other = bytes.fromhex("91 06 02 08 00 00 04 10 83 08 02 08 00 00 04 10")
    fields = _pair(0x82, 40.0, 40.0) + _pair(0x8D, 2.0, 8.0)
    shapes, _ = _read(_obj("Line", fields, marker=other))
    assert len(shapes) == 1 and shapes[0]["x1"] == 40.0
    lone = bytes.fromhex("91 06 02 08 00 00 04 10")  # not repeated: not the marker
    assert _read(_obj("Line", fields, marker=lone)) == ([], {"undecoded": 1})


def test_the_tag_of_a_full_pair_names_the_coordinate_system() -> None:
    for tag, attach in ((0x82, 2), (0x86, 1), (0x88, 0), (0x89, 0)):
        o = _obj("Line", _pair(tag, 0.5, 0.5) + _pair(0x8D, 0.2, 0.4))
        rec = line_record(o, o.index(b"Line") - 5, 4)
        assert rec is not None and rec.attach == attach
    odd = _obj("Line", _pair(0x84, 0.5, 0.5) + _pair(0x8D, 0.2, 0.4))
    assert line_record(odd, odd.index(b"Line") - 5, 4) is None


def test_layer_fractions_go_through_the_axes_y_from_the_top() -> None:
    shapes, _ = _read(_obj("Line", _pair(0x88, 0.25, 0.25) + _pair(0x8D, 0.0, 1.0)))
    assert len(shapes) == 1
    s = shapes[0]
    assert math.isclose(s["x1"], 25.0) and math.isclose(s["x2"], 25.0)
    assert math.isclose(s["y1"], 10.0) and math.isclose(s["y2"], 0.0)  # top of the frame is y_to


def test_a_log_axis_takes_the_fraction_of_the_decade_span() -> None:
    geom = ((1.0, 1000.0, 1.0, 100.0), True, True, FRAME)
    shapes, _ = _read(_obj("Line", _pair(0x88, 0.5, 0.5) + _pair(0x8D, 1.0, 0.0)), geometry=geom)
    assert math.isclose(shapes[0]["x1"], 10**1.5)
    assert math.isclose(shapes[0]["y1"], 1.0) and math.isclose(shapes[0]["y2"], 100.0)


def test_a_page_fraction_goes_through_the_page_and_the_frame() -> None:
    # x = 3200 / 6432 of the page = 0.4975; the frame runs 1000..5400, so (3200-1000)/4400 = 0.5
    px = 3200.0 / 6432.0
    shapes, _ = _read(_obj("Line", _pair(0x86, px, px) + _pair(0x8D, 500 / 4923, 4000 / 4923)))
    assert math.isclose(shapes[0]["x1"], 50.0)
    assert math.isclose(shapes[0]["y1"], 10.0) and math.isclose(shapes[0]["y2"], 0.0)
    _, refused = _read(_obj("Line", _pair(0x86, px, px) + _pair(0x8D, 0.2, 0.4)), page=None)
    assert refused == {"page": 1}


def test_a_sloped_line_is_refused_because_its_diagonal_is_unproven() -> None:
    shapes, refused = _read(_obj("Line", _pair(0x82, 10.0, 60.0) + _pair(0x8D, 1.0, 9.0)))
    assert shapes == [] and refused == {"sloped": 1}


def test_arrows_and_boxes_are_refused_not_drawn() -> None:
    shapes, refused = _read(
        _obj("Arrow", _pair(0x82, 10.0, 10.0) + _pair(0x8D, 1.0, 9.0)),
        _obj("Rect", b""),
        _obj("Circle", b""),
    )
    assert shapes == [] and refused == {"arrow": 1, "box": 2}


def test_a_line_is_clipped_to_the_frame_and_one_wholly_outside_is_refused() -> None:
    shapes, _ = _read(_obj("Line", _pair(0x82, 20.0, 20.0) + _pair(0x8D, -5.0, 30.0)))
    assert (shapes[0]["y1"], shapes[0]["y2"]) == (0.0, 10.0)
    # direction of the record is kept when it runs downward
    shapes, _ = _read(_obj("Line", _pair(0x82, 20.0, 20.0) + _pair(0x8D, 30.0, -5.0)))
    assert (shapes[0]["y1"], shapes[0]["y2"]) == (10.0, 0.0)
    for obj in (
        _obj("Line", _pair(0x82, 150.0, 150.0) + _pair(0x8D, 1.0, 9.0)),  # past the x range
        _obj("Line", _pair(0x82, 20.0, 80.0) + _pair(0x8D, 12.0, 12.0)),  # above the y range
        _obj("Line", _pair(0x82, 150.0, 190.0) + _pair(0x8D, 5.0, 5.0)),  # right of the frame
    ):
        assert _read(obj) == ([], {"outside": 1})


def test_a_hidden_object_a_repeated_name_and_an_unknown_run_draw_nothing() -> None:
    fields = _pair(0x82, 40.0, 40.0) + _pair(0x8D, 2.0, 8.0)
    assert _read(_obj("Line", fields, hidden=True)) == ([], {})
    assert _read(_obj("Line", fields), _obj("Line", fields)) == ([], {})
    assert _read(_obj("Line", fields, marker=b"\x00" * 8)) == ([], {"undecoded": 1})
    single_y = bytes([0x8D, 0x08]) + struct.pack("<d", 3.0)
    assert _read(_obj("Line", _pair(0x82, 40.0, 40.0) + single_y)) == ([], {"undecoded": 1})
    assert _read(_obj("Line", fields), geometry=None)[1] == {"axes": 1}


def test_a_box_record_reads_left_top_width_height() -> None:
    quad = struct.pack("<4d", 0.1, 0.2, 0.3, 0.4)
    o = _obj("Rect", quad + bytes([0, 0, 0x80, 0x3F, 0x87, 0x02, 0x80, 0x3F]), marker=b"")
    rec = box_record(o, o.index(b"Rect") - 5, 4)
    assert rec is not None and (rec.left, rec.top, rec.width, rec.height) == (0.1, 0.2, 0.3, 0.4)


def test_figures_carry_the_drawn_lines_and_the_refusals() -> None:
    fields = _pair(0x82, 40.0, 40.0) + _pair(0x8D, 2.0, 8.0)
    sloped = _pair(0x82, 10.0, 60.0) + _pair(0x8D, 1.0, 9.0)
    shapes, refused = _read(_obj("Line", fields), _obj("Line1", sloped))
    assert [s["name"] for s in shapes] == ["Line"] and refused == {"sloped": 1}
    assert figures_opju.SHAPES_KEY == "drawn_shapes" and figures_opju.REFUSED_KEY.endswith(
        "refused"
    )


# --- the whole import against Origin's own boxes (local corpus only) ---------------------------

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

    fx = t(x, fg["x_from"], fg["x_to"], fg["x_log"])
    fy = t(y, fg["y_to"], fg["y_from"], fg["y_log"])
    return (
        fr["left"] + fx * (fr["right"] - fr["left"]),
        fr["top"] + fy * (fr["bottom"] - fr["top"]),
    )


@pytest.mark.realdata
def test_realdata_every_drawn_line_is_where_origins_box_says() -> None:
    corpus = origin_corpus_dir()
    if corpus is None or not _ORACLE.is_file():
        pytest.skip("needs the local Origin corpus and the page_size oracle")
    oracle = json.loads(_ORACLE.read_text(encoding="utf-8"))
    judged: collections.Counter[str] = collections.Counter()
    wrong: list[str] = []
    for key, rec in oracle.items():
        path = (
            corpus / "public" / key.removeprefix("public/")
            if key.startswith("public/")
            else corpus / key
        )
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
                if len(cand) != 1 or names[pg["name"]] != 1:
                    continue
                fg = cand[0]
                for obj in lay.get("objects", []):
                    if not re.fullmatch(r"Line\d*", obj["name"]):
                        continue
                    hit = [s for s in fg.get("drawn_shapes", []) if s["name"] == obj["name"]]
                    if len(hit) != 1:
                        continue
                    s = hit[0]
                    a, c = _px(fg, s["x1"], s["y1"]), _px(fg, s["x2"], s["y2"])
                    fr = fg["frame"]
                    l0, t0 = obj["left"], obj["top"]
                    r0, b0 = l0 + obj["width"], t0 + obj["height"]
                    if abs(a[0] - c[0]) < 1e-6:
                        lo, hi = max(t0, fr["top"]), min(b0, fr["bottom"])
                        ok = (
                            abs(a[0] - (l0 + r0) / 2) <= 3
                            and abs(min(a[1], c[1]) - lo) <= 4
                            and abs(max(a[1], c[1]) - hi) <= 4
                        )
                        judged["vertical"] += 1
                    else:
                        lo, hi = max(l0, fr["left"]), min(r0, fr["right"])
                        ok = (
                            abs(a[1] - (t0 + b0) / 2) <= 3
                            and abs(min(a[0], c[0]) - lo) <= 4
                            and abs(max(a[0], c[0]) - hi) <= 4
                        )
                        judged["horizontal"] += 1
                    if not ok:
                        wrong.append(f"{key}:{pg['name']}:{obj['name']}")
    assert not wrong, wrong
    assert judged["vertical"] >= 40 and judged["horizontal"] >= 40, judged
