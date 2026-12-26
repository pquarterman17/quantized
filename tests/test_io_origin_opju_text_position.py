"""Text and Legend objects of ``.opju`` pages, read from their unpacked records (F-440 to F-449).

Synthetic objects (``opju_text_builder``) pin the grammar, every header length, the strict refusals,
and what is drawn per attach mode and anchor. The ``realdata`` test replays the whole corpus
against Origin's own read-back (``page_size_oracle/page_size.json``, local only): every field of
every matched object, then every placed point against the oracle's box.
"""

from __future__ import annotations

import collections
import json
import math
import os
from pathlib import Path
from typing import Any

import pytest

from opju_text_builder import ANCHOR_CODE, text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_page_titles import opju_pages
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_marks import framed_mark, framed_position, page_candidate
from quantized.io.origin_project.opju_text_records import record_at, text_records

AXES = (0.0, 10.0, 100.0, 200.0)  # x_from, x_to, y_from, y_to
FRAME = (1000, 500, 5400, 4000)  # 4400 x 3500 page units
GEOM = (AXES, False, False, FRAME)
PAGE = (6432, 4923)
_OLD_STYLE = {
    b"": 1,
    b"\x86\x01\x06": 4,
    b"\x86\x01\x0e": 6,
    b"\x86\x01\x08": 3,
    b"\x86\x01\x80": 0,
}


def _obj(name: str, text: str, a: float = 0.25, b: float = 0.5, **kw: Any) -> bytes:
    """``text_object`` with the keywords the page tests use: ``flag`` is the old rectangle flag
    (attach in the low two bits, 0x10 hidden), ``style_code`` the old anchor bytes, ``rot`` bytes
    or tenths of a degree."""
    flag = kw.pop("flag", 0x20)
    code = kw.pop("style_code", b"")
    rot = kw.pop("rot", 0)
    kw.setdefault("attach", flag & 3)
    kw.setdefault("hidden", bool(flag & 0x10))
    kw.setdefault("anchor", _OLD_STYLE[code])
    kw["rot"] = 900 if isinstance(rot, bytes) and rot else (0 if isinstance(rot, bytes) else rot)
    return text_object(name, text, a, b, **kw)


def _read(*objs: bytes, geometry: Any = GEOM, page: Any = None) -> Any:
    b = b"".join(objs)
    return with_framed_text(None, b, 0, len(b), geometry=geometry, page=page)


def _marks(*objs: bytes, geometry: Any = GEOM, page: Any = None) -> list[dict[str, Any]]:
    got = _read(*objs, geometry=geometry, page=page)
    return got.annotation_marks if got else []


def _rec(**kw: Any) -> Any:
    b = _obj("Text", "Peak", **kw)
    (r,) = text_records(b, 0, len(b))
    return r


@pytest.mark.parametrize(("a", "x"), [(-0.0001, -0.001), (-0.019, -0.19), (0.0, 0.0), (0.03, 0.3)])
def test_a_legend_whose_corner_rounds_off_the_frame_keeps_its_place(a: float, x: float) -> None:
    """A legend at the very corner is stored a rounding outside it (F-1615): it keeps the corner
    Origin has. One that really stands outside the frame is still not placed, and a note keeps its
    strict rule."""
    got = framed_position(_rec(a=a, b=-0.001, attach=0), True, GEOM)
    assert got == pytest.approx((x, 200.1))
    assert framed_position(_rec(a=-0.021, b=0.1, attach=0), True, GEOM) is None
    if a < 0:
        assert framed_position(_rec(a=a, b=0.1, attach=0), False, GEOM) is None


# ---- the reader ---------------------------------------------------------------------------------


def test_every_field_of_a_text_record_is_read_from_the_unpacked_blocks() -> None:
    r = _rec(attach=2, anchor=4, halign=1, rot=900, font=18, colour=0x010000FF, size=(712, 172))
    assert (r.name, r.text, r.attach, r.hidden) == ("Text", "Peak", 2, False)
    assert (r.anchor, r.halign, r.rotation, r.font, r.colour) == (4, 1, 900, 18, 0x010000FF)
    assert (r.a, r.b, r.size) == (0.25, 0.5, (712, 172))


@pytest.mark.parametrize("header_len", [133, 137, 138, 155, 159, 161])
def test_every_header_length_is_read(header_len: int) -> None:
    r = _rec(header_len=header_len, anchor=6)
    assert (r.text, r.anchor, r.a, r.b) == ("Peak", 6, 0.25, 0.5)


@pytest.mark.parametrize("anchor", sorted(ANCHOR_CODE))
def test_every_anchor_code_reads_origins_anchor(anchor: int) -> None:
    assert _rec(anchor=anchor).anchor == anchor


def test_a_long_text_uses_the_two_byte_length() -> None:
    text = "x" * 200
    b = _obj("Text", text)
    (r,) = text_records(b, 0, len(b))
    assert r.text == text


def test_a_box_that_wrapped_in_a_signed_16_bit_field_keeps_its_size() -> None:
    r = _rec(size=(900, 300), box_left_top=(-300, 50))
    assert r.box[0] == -300 and r.size == (900, 300)


@pytest.mark.parametrize("body_len", [100, 102, 104, 110, 112])
def test_a_body_that_is_not_103_or_111_bytes_reads_nothing(body_len: int) -> None:
    b = _obj("Text", "Peak", body_len=body_len)
    assert text_records(b, 0, len(b)) == []


def test_a_text_without_its_nul_is_not_a_record_text() -> None:
    b = _obj("Text", "Peak")
    broken = b.replace(b"\x05Peak\x00", b"\x05Peak\x01")
    (r,) = text_records(broken, 0, len(broken))
    assert r.text is None


def test_a_name_that_is_not_an_identifier_is_not_a_record() -> None:
    b = _obj("Te xt", "Peak")
    assert text_records(b, 0, len(b)) == []


def test_record_at_needs_the_name_header_inside_the_object() -> None:
    b = _obj("Text", "Peak")
    (r,) = text_records(b, 0, len(b))
    assert record_at([r], r.start + 5, "Text") is r
    assert record_at([r], r.start + 5, "Other") is None
    assert record_at([r], r.end + 1, "Text") is None


# ---- what is drawn -----------------------------------------------------------------------------


def test_a_top_left_note_is_drawn_at_its_corner_in_data_units() -> None:
    (m,) = _marks(_obj("Text", "Peak", 0.25, 0.5))
    assert m["text"] == "Peak"
    assert m["x"] == pytest.approx(2.5)  # 0 + 0.25 * 10
    assert m["y"] == pytest.approx(150.0)  # 200 - 0.5 * 100, y counts from the TOP
    assert "anchor" not in m


def test_anchor_zero_with_a_left_halign_is_a_corner_and_with_a_centred_one_is_not_drawn() -> None:
    assert len(_marks(_obj("Text", "Peak", anchor=0, halign=0))) == 1
    assert _marks(_obj("Text", "Peak", anchor=0, halign=1)) == []


@pytest.mark.parametrize(("anchor", "kind"), [(3, "bl"), (5, "cc"), (7, "tr"), (9, "br")])
def test_a_corner_or_centre_anchored_note_is_drawn_on_that_point_of_its_box(
    anchor: int, kind: str
) -> None:
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5, anchor=anchor))
    assert m["anchor"] == kind and (m["x"], m["y"]) == (pytest.approx(5.0), pytest.approx(150.0))


@pytest.mark.parametrize("anchor", [3, 5, 7, 9])
def test_a_note_whose_box_leaves_the_frame_from_its_anchor_is_not_drawn(anchor: int) -> None:
    # the same point at the frame's edge: a bottom-left or centre box hangs out of it
    edge = {3: (0.0, 0.0), 5: (0.0, 0.5), 7: (1.0, 1.0), 9: (0.0, 0.0)}[anchor]
    assert _marks(_obj("Text", "Peak", *edge, anchor=anchor)) == []


@pytest.mark.parametrize(("anchor", "kind"), [(4, "tc"), (6, "bc")])
def test_a_centre_anchored_note_is_drawn_centred(anchor: int, kind: str) -> None:
    (m,) = _marks(_obj("Text", "***", 0.5, 0.5, anchor=anchor))
    assert m["anchor"] == kind


def test_a_centre_anchored_legend_gets_no_position() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", anchor=4))
    assert got is not None and got.legend_pos is None


def test_a_log_axis_takes_the_fraction_of_the_decade_span() -> None:
    geom = ((1.0, 1000.0, 100.0, 200.0), True, False, FRAME)
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5), geometry=geom)
    assert m["x"] == pytest.approx(10**1.5)


def test_a_reversed_axis_keeps_the_fraction_from_the_left_and_the_top() -> None:
    geom = ((10.0, 0.0, 100.0, 200.0), False, False, FRAME)
    (m,) = _marks(_obj("Text", "Peak", 0.25, 0.5), geometry=geom)
    assert m["x"] == pytest.approx(7.5)


def test_a_data_attached_note_hangs_from_the_centre_of_its_box() -> None:
    # F-1464: the corner is (4, 120) and the 900-unit box is 900 / 4400 of the frame's 10 units wide
    (m,) = _marks(_obj("Text", "Peak", 4.0, 120.0, attach=2))
    assert (m["x"], m["y"], m["anchor"]) == (
        pytest.approx(4.0 + 0.5 * 900 / 4400 * 10),
        pytest.approx(120.0),
        "tc",
    )


def test_a_page_attached_note_inside_the_frame_goes_through_the_page_size() -> None:
    # the corner at 0.5 of the page is 3216 units, inside the frame (1000..5400)
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5, attach=1, size=(300, 200)), page=PAGE)
    assert 0.0 < m["x"] < 10.0
    assert _marks(_obj("Text", "Peak", 0.5, 0.5, attach=1)) == []  # no page size


def test_a_multi_line_note_is_one_mark() -> None:
    (m,) = _marks(_obj("Text", "T = 5 K\r\nB = 1 T"))
    assert m["text"] == "T = 5 K\nB = 1 T"


def test_a_hidden_note_is_neither_drawn_nor_listed() -> None:
    got = _read(_obj("Text", "Peak", hidden=True), _obj("Text2", "Shown"))
    assert got is not None and got.annotations == ["Shown"]
    assert [m["text"] for m in got.annotation_marks] == ["Shown"]


def test_a_hidden_legend_has_no_labels_and_no_position() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", hidden=True))
    assert got is None or (got.legend_labels == [] and got.legend_pos is None)


def test_a_legend_gets_its_corner_whatever_its_width() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", 0.05, 0.1, size=(2500, 300)))
    assert got is not None and got.legend_pos is not None
    assert got.legend_pos["x"] == pytest.approx(0.5) and got.legend_pos["y"] == pytest.approx(190.0)


def test_a_legend_anchored_at_its_right_edge_gets_no_position() -> None:
    got = _read(_obj("Legend", "\\l(1) %(1)", anchor=7))
    assert got is not None and got.legend_labels == ["%(1)"] and got.legend_pos is None


@pytest.mark.parametrize(
    ("turn", "anchor", "pivot"),
    [
        (900, 1, "tr"),
        (1800, 1, "br"),
        (2700, 1, "bl"),
        (900, 3, "tl"),
        (900, 7, "br"),
        (2700, 9, "tr"),
    ],
)
def test_a_quarter_turned_note_is_turned_about_the_box_corner_its_turned_box_is_anchored_by(
    turn: int, anchor: int, pivot: str
) -> None:
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5, rot=turn, anchor=anchor, size=(300, 600)))
    assert m["rot"] == turn / 10
    assert m.get("anchor", "tl") == pivot


def test_a_note_turned_by_another_angle_is_listed_not_drawn() -> None:
    got = _read(_obj("Text", "Peak", rot=300))
    assert got is not None and got.annotations == ["Peak"] and got.annotation_marks == []


def test_a_centre_anchored_note_keeps_its_place_at_any_angle() -> None:
    (m,) = _marks(_obj("Text", "Peak", 0.5, 0.5, rot=300, anchor=5))
    assert m["anchor"] == "cc" and m["rot"] == 30.0


@pytest.mark.parametrize("anchor", [4, 6])
def test_a_turned_edge_centre_note_is_not_drawn(anchor: int) -> None:
    assert _marks(_obj("Text", "Peak", 0.5, 0.5, rot=900, anchor=anchor)) == []


def test_a_note_without_a_box_is_not_drawn() -> None:
    got = _read(_obj("Text", "Peak", size=None))
    assert got is not None and got.annotation_marks == []


@pytest.mark.parametrize("ab", [(-0.05, 0.5), (1.2, 0.5), (0.25, -0.1), (0.25, 1.3)])
def test_an_object_whose_corner_is_outside_the_frame_is_not_drawn(ab: tuple[float, float]) -> None:
    assert _marks(_obj("Text", "Peak", *ab)) == []


def test_a_box_that_ends_past_the_frame_is_not_drawn() -> None:
    assert _marks(_obj("Text", "Peak", 0.99, 0.5, size=(900, 300))) == []
    assert _marks(_obj("Text", "Peak", 0.5, 0.99, size=(900, 300))) == []


def test_no_geometry_means_no_position() -> None:
    assert _marks(_obj("Text", "Peak"), geometry=None) == []
    got = _read(_obj("Legend", "\\l(1) %(1)"), geometry=None)
    assert got is not None and got.legend_pos is None


def test_a_degenerate_axis_or_a_missing_frame_draws_nothing() -> None:
    assert _marks(_obj("Text", "Peak"), geometry=((1.0, 1.0, 0.0, 1.0), False, False, FRAME)) == []
    assert _marks(_obj("Text", "Peak"), geometry=(AXES, False, False, None)) == []


def test_an_object_with_no_header_is_listed_and_not_drawn() -> None:
    b = _obj("Text", "Peak")
    r = text_records(b, 0, len(b))[0]
    got = with_framed_text(None, b[r.start + 40 :], 0, len(b), geometry=GEOM)
    assert got is None or got.annotation_marks == []


def test_the_placement_functions_take_the_record_alone() -> None:
    r = _rec(anchor=6)
    assert framed_mark(r, GEOM)[2] == "bc"  # type: ignore[index]
    assert framed_position(r, False, GEOM) is None  # a centre is not a corner
    assert page_candidate(r, PAGE) is None  # layer-attached


def test_a_routed_note_set_keeps_its_own_marks() -> None:
    from quantized.io.origin_project.opju_figure_text import FigureText

    routed = FigureText(
        "", "", "", [], "", ["Routed"], [{"text": "Routed", "x": 1.0, "y": 2.0}], None
    )
    b = _obj("Text", "Peak")
    got = with_framed_text(routed, b, 0, len(b), geometry=GEOM)
    assert got is not None and got.annotation_marks == [{"text": "Routed", "x": 1.0, "y": 2.0}]


def test_the_figure_import_hands_the_layer_geometry_to_the_framed_reader(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    seen: list[Any] = []
    real = figures_opju.with_framed_text

    def spy(*args: Any, **kw: Any) -> Any:
        seen.append(args[6] if len(args) > 6 else kw.get("geometry"))
        return real(*args, **kw)

    monkeypatch.setattr(figures_opju, "with_framed_text", spy)
    paths = sorted(origin_corpus_dir().glob("*.opju"))
    if not paths:
        pytest.skip("no corpus project at the top of the Origin corpus")
    figs = figures_opju.extract_figures_opju(paths[0].read_bytes())
    if not figs:
        pytest.skip("the first top-level project has no figure")
    assert len(seen) == len(figs)
    for fig, g in zip(figs, seen, strict=True):
        assert g[0] == (fig["x_from"], fig["x_to"], fig["y_from"], fig["y_to"])
        assert (g[1], g[2]) == (fig["x_log"], fig["y_log"])


# ---- the whole corpus against Origin's read-back -------------------------------------------------


def _oracle() -> dict[str, Any] | None:
    root = Path(os.environ.get("QZ_ORIGIN_SPECIMENS_W35") or Path.home() / "origin_specimens_w35")
    path = root / "page_size_oracle" / "page_size.json"
    if not path.is_file():
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]
    except (OSError, ValueError):
        return None


# Origin's anchor -> the part of its box (across, down) the position field names (F-442)
_ANCHOR_AT = {
    1: (0, 0), 0: (0, 0), 3: (0, 1), 4: (0.5, 0), 5: (0.5, 0.5), 6: (0.5, 1), 7: (1, 0), 9: (1, 1)
}  # fmt: skip

_NOT_TEXT = (
    "line",
    "arrow",
    "rect",
    "circle",
    "bracket",
    "polyline",
    "style",
    "table",
    "latex",
    "hline",
    "vline",
    "pie_",
)


def _inverse(v: float, lo: float, hi: float, log: bool) -> float:
    if log:
        return (math.log10(v) - math.log10(lo)) / (math.log10(hi) - math.log10(lo))
    return (v - lo) / (hi - lo)


@pytest.mark.realdata
def test_realdata_every_text_record_field_and_placed_point_equals_origins() -> None:
    """Zero different on attach, anchor, halign and rotation of every object matched by name (in
    file order within its page), and every placed point on Origin's box: the top-left of the box
    (or, for anchor 0, of its text, inside the frame margin), the top or bottom centre."""
    oracle = _oracle()
    if not oracle:
        pytest.skip("page oracle absent")
    corpus = origin_corpus_dir()
    diff: collections.Counter[str] = collections.Counter()
    judged: collections.Counter[tuple[str, int, int]] = collections.Counter()
    boxes: collections.Counter[str] = collections.Counter()
    for rel, row in oracle.items():
        path = corpus / rel
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if not path.is_file():
            continue
        raw = path.read_bytes()
        pages = opju_pages(raw)
        spans = {
            n: (o, pages[i + 1][0] if i + 1 < len(pages) else len(raw))
            for i, (o, n) in enumerate(pages)
        }
        figs = {(f["name"], f["layer"]): f for f in figures_opju.extract_figures_opju(raw)}
        for page in row["pages"]:
            span = spans.get(page["name"])
            if span is None:
                continue
            recs = text_records(raw, *span)
            wanted = [
                (li, o)
                for li, layer in enumerate(page["layers"])
                for o in layer["objects"]
                if not o["name"].lower().startswith(_NOT_TEXT)
            ]
            for name in {o["name"].lower() for _, o in wanted}:
                ws = [(li, o) for li, o in wanted if o["name"].lower() == name]
                rs = [r for r in recs if r.name.lower() == name]
                if len(ws) != len(rs):
                    continue
                for (li, o), r in zip(ws, rs, strict=True):
                    if o.get("anchor") is None:
                        continue
                    diff["attach"] += r.attach != o["attach"]
                    diff["anchor"] += r.anchor != o["anchor"]
                    diff["halign"] += r.halign != o["halign"]
                    diff["rotation"] += r.rotation / 10 != o["rotate"]
                    if r.size is not None and name != "legend":
                        boxes["all"] += 1
                        boxes["near"] += -80 <= o["width"] - r.size[0] <= 60  # frame margin
                    fig = figs.get((page["name"], li + 1))
                    if not fig or not fig.get("frame") or page.get("width") is None:
                        continue
                    fr = fig["frame"]
                    geom = (
                        (fig["x_from"], fig["x_to"], fig["y_from"], fig["y_to"]),
                        fig["x_log"],
                        fig["y_log"],
                        (fr["left"], fr["top"], fr["right"], fr["bottom"]),
                    )
                    size = (int(page["width"]), int(page["height"]))
                    legend = name == "legend"
                    got = (
                        framed_position(r, True, geom, size)
                        if legend
                        else framed_mark(r, geom, size)
                    )
                    if got is None:
                        continue
                    fx = _inverse(got[0], fig["x_from"], fig["x_to"], fig["x_log"])
                    fy = _inverse(got[1], fig["y_to"], fig["y_from"], fig["y_log"])
                    px = fr["left"] + fx * (fr["right"] - fr["left"])
                    py = fr["top"] + fy * (fr["bottom"] - fr["top"])
                    # the point is the anchor's point of Origin's box, turned or not (F-1002)
                    ax, ay = _ANCHOR_AT[r.anchor]
                    ex, ey = o["left"] + ax * o["width"], o["top"] + ay * o["height"]
                    if not legend and r.anchor == 1 and got[2] == "tc":  # F-1464: box centre
                        ex = o["left"] + o["width"] / 2
                    if r.anchor == 0 and r.halign == 1:  # F-665: the CENTRE of an axis title
                        ex, ey = o["left"] + o["width"] / 2, o["top"] + o["height"] / 2
                        judged[("centred", r.attach, r.anchor)] += 1
                    elif r.anchor == 0:  # the text's corner, inside the object's margin
                        ex, ey = r.box[0], r.box[1]
                    elif r.rotation:
                        judged[("turned", r.attach, r.anchor)] += 1
                    wrong = (
                        abs(px - ex) / page["width"] > 0.003
                        or abs(py - ey) / page["height"] > 0.004
                    )
                    diff["placed point"] += wrong
                    judged[("legend" if legend else "note", r.attach, r.anchor)] += 1
    assert sum(judged.values()) > 1000
    assert not +diff, dict(diff)
    # the turned notes the import now draws, judged on Origin's TURNED box (F-1002): 8 of them
    assert sum(v for k, v in judged.items() if k[0] == "turned") >= 8
    # the header box is the text's own rectangle: the oracle's box adds the object's frame margin,
    # and a stale box (a text edited since) is off by more: 98 % agree
    assert boxes["near"] >= 0.95 * boxes["all"] > 0
