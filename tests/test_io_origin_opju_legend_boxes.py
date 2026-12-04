r"""Legend boxes told apart (F-750): the boxes of one layer become separate legends where they can.

F-641 merged every legend box of a layer into ONE legend at the first box's place. Where the
boxes name different plots and every box has a decoded place, the importer now also hands up
each box (``legend_boxes``: its plots and its place) so the app can draw two legends as Origin
does; otherwise (a title, a dotted entry, a place that did not decode, or a plot named twice: a
leftover copy) the one merged legend stays. Synthetic windows pin the rule; the ``realdata`` test
replays it over the local corpus: exactly the layers whose boxes name different plots split.
"""

from __future__ import annotations

from pathlib import Path

import pytest

from opju_text_builder import text_object
from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_legend_names import kept_legend_boxes, split_legend_boxes
from quantized.io.origin_project.opju_text_frames import with_framed_text

GEOM = ((0.0, 10.0, 100.0, 200.0), False, False, (1000, 500, 5400, 4000))
AXES = (text_object("XB", "x"), text_object("YL", "y"))
L = "\\l"


def _framed(*objs: bytes):  # type: ignore[no-untyped-def]
    b = b"".join(objs)
    return with_framed_text(None, b, 0, len(b), (), 1, GEOM)


def test_two_boxes_that_name_different_plots_are_two_legends() -> None:
    legend = text_object("Legend", f"{L}(1) a\r\n{L}(2) b", 0.1, 0.1)
    text = text_object("Text", f"{L}(3) c", 0.6, 0.5)
    got = _framed(legend, text, *AXES)
    assert got is not None
    assert [b["plots"] for b in got.legend_boxes] == [[0, 1], [2]]
    assert got.legend_boxes[0]["pos"] == got.legend_pos  # the Legend object places the first
    assert got.legend_boxes[1]["pos"] != got.legend_boxes[0]["pos"]
    assert got.legend_labels == ["a", "b", "c"]  # the merged captions are still all there


def test_a_copy_of_the_same_plots_stays_one_merged_legend() -> None:
    legend = text_object("Legend", f"{L}(1) a\r\n{L}(2) b", 0.1, 0.1)
    copy = text_object("Text", f"{L}(1) a\r\n{L}(2) b", 0.6, 0.5)
    got = _framed(legend, copy, *AXES)
    assert got is not None and got.legend_boxes == ()
    assert got.legend_labels == ["a", "b"]


def test_one_box_is_never_split() -> None:
    got = _framed(text_object("Legend", f"{L}(1) a", 0.1, 0.1), *AXES)
    assert got is not None and got.legend_boxes == ()


def test_split_needs_every_place_and_only_plain_entries() -> None:
    a = ([f"{L}(1) a"], (1.0, 2.0))
    b = ([f"{L}(2) b"], (3.0, 4.0))
    assert split_legend_boxes([a, b]) == [
        {"plots": [0], "pos": {"x": 1.0, "y": 2.0}},
        {"plots": [1], "pos": {"x": 3.0, "y": 4.0}},
    ]
    assert split_legend_boxes([a, ([f"{L}(2) b"], None)]) is None  # a place that did not decode
    assert split_legend_boxes([a, (["Title", f"{L}(2) b"], (3.0, 4.0))]) is None  # a title line
    assert split_legend_boxes([a, ([f"{L}(2.1) b"], (3.0, 4.0))]) is None  # a dotted entry
    assert split_legend_boxes([a, ([f"{L}(1) again"], (3.0, 4.0))]) is None  # a plot named twice
    assert split_legend_boxes([a, ([f"{L}(2) b", f"{L}(2) twice"], (3.0, 4.0))]) is None
    assert split_legend_boxes([a]) is None
    assert split_legend_boxes([]) is None


def test_omitted_curves_renumber_the_plots_and_a_box_that_lost_all_goes() -> None:
    boxes = [
        {"plots": [0, 2], "pos": {"x": 1.0, "y": 2.0}},
        {"plots": [3, 1], "pos": {"x": 3.0, "y": 4.0}},
    ]
    kept = kept_legend_boxes(boxes, {1})  # the curve at 0-based position 1 is gone
    assert [b["plots"] for b in kept] == [[0, 1], [2]]
    assert kept_legend_boxes(boxes, {0, 2}) == []  # the first box lost every plot: no pair left
    assert kept_legend_boxes(boxes, set()) == boxes


CORPUS = origin_corpus_dir()


def _opju(name: str) -> Path:
    return next(CORPUS.rglob(name), CORPUS / name)


@pytest.mark.realdata
@pytest.mark.parametrize(
    ("project", "graph", "plots"),
    [
        ("hyperspectral.opju", "Graph1", [[5, 4, 6], [0, 3, 1, 2]]),
        ("Raman.opju", "Graph2", [[0], [1]]),
    ],
)
def test_the_corpus_layers_whose_boxes_name_different_plots_split(
    project: str, graph: str, plots: list[list[int]]
) -> None:
    path = _opju(project)
    if not has_project(path):
        pytest.skip(f"{project} is not in the local corpus")
    fig = next(f for f in extract_figures_opju(path.read_bytes()) if f["name"] == graph)
    assert [b["plots"] for b in fig["legend_boxes"]] == plots
    assert fig["legend_boxes"][0]["pos"] == fig["legend_pos"]


@pytest.mark.realdata
@pytest.mark.parametrize("project", ["UnpolPlots.opju", "figures.opju"])
def test_the_corpus_layers_with_a_copied_box_stay_merged(project: str) -> None:
    path = _opju(project)
    if not has_project(path):
        pytest.skip(f"{project} is not in the local corpus")
    figs = extract_figures_opju(path.read_bytes())
    assert [f["name"] for f in figs if f.get("legend_boxes")] == []
