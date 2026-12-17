"""A note whose corner lies OUTSIDE its layer's frame (F-1150): a caption under the axis, a tag
above the frame.

An attach-0 top-left note stores its corner as a fraction of the layer's frame, which may be below 0
or above 1. The header box says where Origin put it, and the object's own ``left`` / ``top`` equal
``frame + fraction * size`` on every such object of the oracle corpus, so the corner is drawn
is (``opju_text_marks._off_frame_fits``), flagged ``off_frame`` so the screen never pulls it back
inside. Synthetic objects pin the rule and its refusals; the ``realdata`` tests replay Origin's own
read-back (``page_size_oracle``, local only) and the TEA_ExcelGraphs ``Graph9`` caption.
"""

from __future__ import annotations

from typing import Any

import pytest

from opju_text_builder import text_object
from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju, read_origin_books
from quantized.io.origin_project.import_manifest import origin_figures_and_fidelity
from quantized.io.origin_project.opju_text_frames import with_framed_text
from quantized.io.origin_project.opju_text_marks import framed_mark, framed_position, leaves_frame
from quantized.io.origin_project.opju_text_records import text_records
from test_io_origin_opju_page_record import _key, _object_texts, _oracle, _projects

AXES = (0.0, 10.0, 100.0, 200.0)  # x_from, x_to, y_from, y_to
FRAME = (1000, 500, 5400, 4000)  # 4400 x 3500 page units
GEOM = (AXES, False, False, FRAME)
PAGE = (6432, 4923)


TURNED = (*GEOM, True)  # the layer's axes are exchanged: X runs up the page, Y across it


def _marks(a: float, b: float, geometry: Any = GEOM, **kw: Any) -> list[dict[str, Any]]:
    kw.setdefault("size", (400, 100))  # one line, so the tick bands are 80 units deep
    obj = text_object("Text", "Caption", a, b, **kw)
    got = with_framed_text(None, obj, 0, len(obj), geometry=geometry, page=PAGE)
    return got.annotation_marks if got else []


def test_a_caption_under_the_frame_is_drawn_where_its_corner_is() -> None:
    (m,) = _marks(0.25, 1.05)  # 500 + 1.05 * 3500 = 4175, box to 4475 on a 4923 page
    assert m["text"] == "Caption"
    assert m["x"] == pytest.approx(2.5)
    assert m["y"] == pytest.approx(95.0)  # 200 - 1.05 * 100, y counts from the TOP
    assert m["off_frame"] is True
    assert "anchor" not in m


@pytest.mark.parametrize(
    "ab", [(0.25, -0.1), (1.12, 0.5), (0.25, 1.05), (-0.2, 0.5), (1.12, 1.05)], ids=str
)
def test_a_corner_off_the_frame_on_any_side_is_drawn_and_flagged(ab: tuple[float, float]) -> None:
    (m,) = _marks(*ab)
    assert m["off_frame"] is True


def test_a_note_inside_the_frame_is_not_flagged() -> None:
    (m,) = _marks(0.25, 0.5)
    assert "off_frame" not in m


def test_a_box_that_reaches_the_tick_numbers_of_its_frame_is_not_drawn() -> None:
    # F-1150: 0.02 of the frame (70 units) under the frame is inside the band of its numbers
    assert _marks(0.25, 1.02) == []
    assert _marks(0.25, 1.05)  # 175 units under it is clear of the band (152)
    assert _marks(-0.05, 0.5) == []  # a hand-made label among the left numbers
    assert _marks(0.9, 0.97, size=(900, 300)) == []  # a corner inside, its box hangs into it


def test_the_flag_follows_the_point_not_the_record() -> None:
    assert leaves_frame(2.5, 95.0, GEOM)  # below the bottom (y 100)
    assert leaves_frame(-1.0, 150.0, GEOM)
    assert not leaves_frame(2.5, 150.0, GEOM)
    assert not leaves_frame(0.0, 200.0, GEOM)  # on the frame's corner
    log = ((1.0, 1000.0, 1.0, 1000.0), True, True, FRAME)
    assert leaves_frame(0.5, 10.0, log) and not leaves_frame(10.0, 10.0, log)


def test_a_box_that_leaves_the_page_is_not_drawn() -> None:
    assert _marks(0.25, 1.3) == []  # 500 + 1.3 * 3500 = 5050 on a 4923 page
    assert _marks(0.25, 1.1, size=(900, 600)) == []  # 4350 + 600 > 4923
    assert _marks(1.3, 0.5) == []  # 1000 + 1.3 * 4400 = 6720 on a 6432 page
    assert _marks(-0.5, 0.5) == []  # 1000 - 2200 < 0


def test_without_the_page_size_nothing_outside_the_frame_is_drawn() -> None:
    obj = text_object("Text", "Caption", 0.25, 1.05)
    got = with_framed_text(None, obj, 0, len(obj), geometry=GEOM, page=None)
    assert got is not None and got.annotation_marks == []


def test_a_page_attached_note_outside_the_frame_is_not_placed_here() -> None:
    assert _marks(0.25, 1.05, attach=1) == []  # attach 1 goes to the page pass (F-366)


def test_a_data_attached_note_outside_the_frame_is_placed_from_its_box_centre() -> None:
    # F-1463 / F-1464: 62 of 62 oracle notes of anchor 1 off the frame equal frame + fraction * size;
    # the 400-unit box is 0.0909 of the frame's 10 units wide, so its centre is 0.4545 units on
    (m,) = _marks(2.5, 80.0, attach=2)
    assert m["off_frame"] is True and m["anchor"] == "tc"
    assert (m["x"], m["y"]) == (pytest.approx(2.5 + 0.4545, abs=1e-3), pytest.approx(80.0))
    assert _marks(2.5, 80.0, attach=2, anchor=0) == []  # only the top-left anchor is proven


def test_a_rotated_or_hidden_or_centred_note_outside_the_frame_is_not_placed_here() -> None:
    assert _marks(0.25, 1.05, rot=450) == []
    assert _marks(0.25, 1.05, hidden=True) == []
    assert _marks(0.25, 1.05, anchor=4) == []  # a centre anchor keeps its own frame rules (F-464)


def test_a_note_with_no_box_is_not_placed_outside_the_frame() -> None:
    assert _marks(0.25, 1.05, size=None) == []


def test_a_legend_outside_the_frame_is_not_placed() -> None:
    obj = text_object("Legend", "\\l(1) %(1)", 0.25, 1.05, size=(400, 100))
    (r,) = text_records(obj, 0, len(obj))
    assert framed_mark(r, GEOM, PAGE) is not None  # a NOTE reading of the same record is drawn
    got = with_framed_text(None, obj, 0, len(obj), geometry=GEOM, page=PAGE)
    assert got is not None and got.legend_pos is None


def _page_fractions(f: dict[str, Any], m: dict[str, Any]) -> tuple[float, float]:
    """The mark's place as fractions of the frame (across from the left, down from the top), the
    way the screen draws it: a turned layer runs Y across the page and X up it."""
    if f.get("axes_exchanged"):
        return (
            (m["y"] - f["y_from"]) / (f["y_to"] - f["y_from"]),
            (f["x_to"] - m["x"]) / (f["x_to"] - f["x_from"]),
        )
    return (
        (m["x"] - f["x_from"]) / (f["x_to"] - f["x_from"]),
        (m["y"] - f["y_to"]) / (f["y_from"] - f["y_to"]),
    )


def test_a_turned_layer_places_a_note_on_the_page_not_on_its_data_axes() -> None:
    # 0.25 across the frame is 25 % along Y (100 to 200); 1.05 down is below X's bottom (0 to 10)
    (m,) = _marks(0.25, 1.05, TURNED)
    assert m["x"] == pytest.approx(10.0 - 1.05 * 10.0)  # X: x_to at the top, x_from at the bottom
    assert m["y"] == pytest.approx(125.0)
    assert m["off_frame"] is True
    (inside,) = _marks(0.25, 0.5, TURNED)
    assert (inside["x"], inside["y"]) == (pytest.approx(5.0), pytest.approx(125.0))
    assert "off_frame" not in inside


def test_a_turned_layer_does_not_draw_a_data_attached_note() -> None:
    assert _marks(2.5, 150.0, TURNED, attach=2) == []
    assert len(_marks(2.5, 150.0, GEOM, attach=2)) == 1


def test_a_turned_layer_leaves_a_legend_where_it_was() -> None:
    obj = text_object("Legend", "\\l(1) %(1)", 0.25, 0.5)
    (r,) = text_records(obj, 0, len(obj))
    assert framed_position(r, True, TURNED) == framed_position(r, True, GEOM)


# ---- Origin's own read-back ---------------------------------------------------------------------

_TEA = "public/niloofarcrno_Techno-Economic-Model/TEA_ExcelGraphs.opju"


@pytest.mark.realdata
def test_realdata_tea_graph9_caption_stands_under_its_axis() -> None:
    project = origin_corpus_dir() / _TEA
    if not project.is_file():
        pytest.skip("TEA_ExcelGraphs not present")
    figs, _ = origin_figures_and_fidelity(
        project.read_bytes(), ".opju", read_origin_books(project)
    )
    (f,) = [f for f in figs if f["name"] == "Graph9"]
    (m,) = f["annotation_marks"]
    assert m["text"] == "Changes in NPV (%)" and m["off_frame"] is True
    # the corner Origin reports (left 4067, top 4614 of a 7373 x 5058 page) through the frame
    fr = f["frame"]
    fx, fy = _page_fractions(f, m)
    assert fr["left"] + fx * (fr["right"] - fr["left"]) == pytest.approx(4067, abs=2)
    assert fr["top"] + fy * (fr["bottom"] - fr["top"]) == pytest.approx(4614, abs=2)
    assert fy > 1  # under the frame


@pytest.mark.realdata
def test_realdata_every_off_frame_note_sits_where_origin_puts_it() -> None:
    """Every mark flagged ``off_frame`` lies on the ``left`` / ``top`` Origin reports for one object
    of its text on its layer (taken back to page units through the decoded frame): zero wrong, and
    about a hundred are drawn that the frame test used to refuse."""
    oracle = _oracle("page_size.json", "page_size_oracle")
    legends = _oracle("legends.json", "legend_oracle")
    if not oracle or not legends:
        pytest.skip("oracle absent")
    drawn = wrong = 0
    for rel, row, raw in _projects(oracle):
        texts = _object_texts(legends, rel)
        pages = {p["name"]: p for p in row["pages"] if p.get("width") is not None}
        for f in figures_opju.extract_figures_opju(raw):
            p = pages.get(f["name"])
            if p is None or f["layer"] - 1 >= len(p["layers"]) or not f.get("frame"):
                continue
            if f["x_log"] or f["y_log"]:
                continue
            index = f["layer"] - 1
            objs = [
                (o, _key(texts.get((f["name"], index, o["name"]), "")))
                for o in p["layers"][index]["objects"]
                if o["name"] != "legend"
            ]
            fr = f["frame"]
            for m in f["annotation_marks"]:
                if not m.get("off_frame"):
                    continue
                same = [o for o, key in objs if key and key == _key(m["text"])]
                fx, fy = _page_fractions(f, m)
                px = fr["left"] + fx * (fr["right"] - fr["left"])
                py = fr["top"] + fy * (fr["bottom"] - fr["top"])
                # a data-attached single-line note hangs from its box's top-CENTRE (F-1464)
                near = [
                    o
                    for o in same
                    if abs(px - (o["width"] / 2 if m.get("anchor") == "tc" else 0) - o["left"])
                    / p["width"]
                    < 0.003
                    and abs(py - o["top"]) / p["height"] < 0.004
                ]
                drawn += 1
                wrong += not near
    assert wrong == 0
    assert drawn >= 90  # 107 at the time of writing
