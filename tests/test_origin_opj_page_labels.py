"""A panel letter outside every frame of an ``.opj`` page is a page label, not a mark pulled into
the nearest panel."""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.opj_page_marks import pin_outside_marks, place_window_marks

PAGE = {"width": 1000, "height": 1000}


def _fig(layer: int, left: int, right: int, marks: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "layer": layer,
        "frame": {"left": left, "top": 100, "right": right, "bottom": 900},
        "page": PAGE,
        "x_from": 0.0,
        "x_to": 1.0,
        "x_log": False,
        "y_from": 0.0,
        "y_to": 1.0,
        "y_log": False,
        "annotation_marks": marks,
    }


def _mark(text: str, x1: int, y1: int) -> dict[str, Any]:
    geom = {"anchor": (x1, y1), "box": (x1, y1, x1 + 40, y1 + 30), "rotation": 0}
    return {"text": text, "x": 0.0, "y": 1.1, "_geom": geom}


def test_a_letter_above_the_right_panel_labels_that_panel() -> None:
    marks = [_mark("(a)", 80, 30), _mark("(b)", 560, 30), _mark("inside", 200, 200)]
    figs = [_fig(1, 100, 450, marks), _fig(2, 560, 910, [])]
    place_window_marks(figs)
    pin_outside_marks(figs, [True, True])
    assert [n["text"] for n in figs[0]["page_notes"]] == ["(a)"]
    assert [n["text"] for n in figs[1]["page_notes"]] == ["(b)"]
    assert figs[1]["page_notes"][0]["u"] == 0.0
    assert [m["text"] for m in figs[0]["annotation_marks"]] == ["inside"]
    assert all("_cand" not in m for f in figs for m in f["annotation_marks"])


def test_a_page_of_one_panel_keeps_its_marks() -> None:
    figs = [_fig(1, 100, 900, [_mark("(a)", 20, 30)]), _fig(2, 100, 900, [])]
    place_window_marks(figs)
    pin_outside_marks(figs, [True, True])
    assert [m["text"] for m in figs[0]["annotation_marks"]] == ["(a)"]
    assert "page_notes" not in figs[0]


@pytest.mark.realdata
def test_realdata_every_panel_of_comainfig_keeps_its_own_letter() -> None:
    path = origin_corpus_dir() / "PNR.opj"
    if not has_project(path):
        pytest.skip("PNR.opj not present")
    from quantized.io.origin_project.figures import extract_figures

    figs = [f for f in extract_figures(path.read_bytes()) if f["name"] == "CoMainFigMerged"]
    notes = {f["layer"]: [n["text"] for n in f.get("page_notes", [])] for f in figs}
    assert {k: v for k, v in notes.items() if v} == {1: ["(a)"], 2: ["(b)"], 4: ["(c)"], 5: ["(d)"]}
