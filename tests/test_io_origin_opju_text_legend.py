"""A Legend that holds only plain text is a note: it stands where its anchor says (F-1340).

Origin draws a Legend object whose text has no ``\\l(`` sample and no ``%(`` reference as a framed
text box (JV-Study ``Yellow``: "Pb0.5 Sn0.5 I2" in the plot's colour, bottom right). Its field is
the corner its ``anchor`` names (F-442: 7 is the top-right), so it is drawn through the note's
placement, whatever width the app draws the text at. A legend of curve entries is untouched.
"""

from __future__ import annotations

import collections
from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project import figures_opju
from quantized.io.origin_project.opju_page_titles import opju_pages
from quantized.io.origin_project.opju_text_records import text_records
from quantized.io.origin_project.origin_richtext import clean_richtext
from test_io_origin_opju_text_position import (
    _ANCHOR_AT,
    FRAME,
    GEOM,
    _inverse,
    _marks,
    _obj,
    _oracle,
    _read,
)


def test_a_text_legend_anchored_at_its_right_edge_is_a_note_at_that_corner() -> None:
    # field 0.75 of the frame's width, 0.25 of its height: x = 7.5, y = 200 - 0.25 * 100
    (m,) = _marks(_obj("Legend", "Pb\\-(0.5) I\\-(2)", 0.75, 0.25, anchor=7, colour=0x01000FF0))
    assert m["anchor"] == "tr" and m["x"] == pytest.approx(7.5) and m["y"] == pytest.approx(175.0)
    assert m["text"] == "Pb\u2080.\u2085 I\u2082" and m["color"] == "#F00F00"


def test_a_text_legend_at_the_top_left_is_a_plain_note() -> None:
    (m,) = _marks(_obj("Legend", "Update All", 0.2, 0.3, anchor=1))
    assert "anchor" not in m and m["x"] == pytest.approx(2.0)


def test_a_legend_of_curve_entries_is_not_a_note() -> None:
    assert _marks(_obj("Legend", "\\l(1) %(1)", anchor=7)) == []
    got = _read(_obj("Legend", "\\l(1) %(1)", anchor=7))
    assert got is not None and got.legend_labels == ["%(1)"]


@pytest.mark.parametrize("text", ["\\c2(Red)\r\n\\c3(Blue)", "%(1) a", "$(v)", "\\p(3)x"])
def test_a_line_with_its_own_colour_size_or_reference_is_not_one_notes_look(text: str) -> None:
    assert _marks(_obj("Legend", text, anchor=7)) == []


def test_a_hidden_text_legend_is_not_drawn() -> None:
    assert _marks(_obj("Legend", "Peak", anchor=7, hidden=True)) == []


def test_a_text_legend_off_the_frame_is_left_unplaced() -> None:
    assert _marks(_obj("Legend", "Peak", 1.6, 0.25, anchor=7)) == []
    assert GEOM[3] == FRAME  # the frame the synthetic layer stands in


@pytest.mark.realdata
def test_realdata_a_text_legend_stands_on_origins_own_box() -> None:
    """Every text legend the import draws is on the anchor's point of Origin's own box."""
    oracle = _oracle()
    if not oracle:
        pytest.skip("page oracle absent")
    corpus = origin_corpus_dir()
    judged: collections.Counter[str] = collections.Counter()
    wrong: list[str] = []
    for rel, row in oracle.items():
        path = corpus / rel
        if rel == "_meta" or row.get("status") != "ok" or not rel.endswith(".opju"):
            continue
        if not path.is_file():
            continue
        raw = path.read_bytes()
        pages = opju_pages(raw)
        spans = {n: (o, pages[i + 1][0] if i + 1 < len(pages) else len(raw))
                 for i, (o, n) in enumerate(pages)}
        figs = {(f["name"], f["layer"]): f for f in figures_opju.extract_figures_opju(raw)}
        for page in row["pages"]:
            span = spans.get(page["name"])
            if span is None or page.get("width") is None:
                continue
            recs = [r for r in text_records(raw, *span) if r.name.lower() == "legend"]
            boxes = [
                (li, o)
                for li, layer in enumerate(page["layers"])
                for o in layer["objects"]
                if o["name"].lower() == "legend"
            ]
            if len(recs) != len(boxes):
                continue
            for r, (li, o) in zip(recs, boxes, strict=True):
                fig = figs.get((page["name"], li + 1))
                if not fig or not fig.get("frame") or r.text is None:
                    continue
                shown = "\n".join(clean_richtext(t) for t in r.text.replace("\r", "").split("\n"))
                mark = next((m for m in fig["annotation_marks"] if m["text"] == shown), None)
                if mark is None:
                    continue
                judged[rel] += 1
                wrong += _off_box(mark, fig, o, r, page, rel)
    assert sum(judged.values()) >= 3
    assert not wrong, wrong[:5]


def _off_box(mark: dict[str, Any], fig: dict[str, Any], o: dict[str, Any], r: Any,
             page: dict[str, Any], rel: str) -> list[str]:
    fr = fig["frame"]
    fx = _inverse(mark["x"], fig["x_from"], fig["x_to"], fig["x_log"])
    fy = _inverse(mark["y"], fig["y_to"], fig["y_from"], fig["y_log"])
    px = fr["left"] + fx * (fr["right"] - fr["left"])
    py = fr["top"] + fy * (fr["bottom"] - fr["top"])
    ax, ay = _ANCHOR_AT[r.anchor]
    ex, ey = o["left"] + ax * o["width"], o["top"] + ay * o["height"]
    if r.anchor == 0:
        ex, ey = r.box[0], r.box[1]
    bad = abs(px - ex) / page["width"] > 0.003 or abs(py - ey) / page["height"] > 0.004
    return [f"{rel} {page['name']} {mark['text'][:20]}"] if bad else []
