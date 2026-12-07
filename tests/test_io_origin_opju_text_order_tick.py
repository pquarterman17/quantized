"""Legend row order (F-872) and the tick-number size (F-871) of an imported ``.opju`` layer."""

from __future__ import annotations

from pathlib import Path

import pytest

from origin_corpus import has_project, origin_corpus_dir
from quantized.io.origin_project.figures_opju import extract_figures_opju
from quantized.io.origin_project.opju_legend_order import (
    kept_legend_order,
    legend_order,
    legend_order_field,
)
from quantized.io.origin_project.opju_tick_size import layer_tick_pt, with_tick_pt

CORPUS = origin_corpus_dir()


def test_a_legend_lists_its_rows_in_the_order_of_its_text() -> None:
    assert legend_order(["\\l(3) C", "\\l(2) B", "\\l(1) A"]) == (2, 1, 0)
    assert legend_order(["\\l(2) B \\l(1) A"]) == (1, 0)  # two entries on one line


def test_plot_order_dotted_entries_and_repeats_state_nothing() -> None:
    assert legend_order(["\\l(1) A", "\\l(2) B"]) == ()
    assert legend_order(["\\l(2.1) A", "\\l(1.1) B"]) == ()  # another layer's plots
    assert legend_order(["\\l(2) A", "\\l(2) B", "\\l(1) C"]) == ()  # a plot named twice
    assert legend_order([]) == ()


def test_omitted_curves_leave_the_order_and_renumber_it() -> None:
    assert kept_legend_order([2, 1, 0], {1}) == [1, 0]
    assert kept_legend_order([2, 1, 0], {0, 1}) == []  # one row: plot order
    assert legend_order_field((2, 1, 0), set()) == {"legend_order": [2, 1, 0]}
    assert legend_order_field((), set()) == {}


def test_a_tick_size_is_added_only_beside_a_title_size() -> None:
    tick = {"text_pt": {"tick": 28}}
    assert with_tick_pt({"text_pt": {"x_title": 36}}, tick) == {
        "text_pt": {"x_title": 36, "tick": 28}
    }
    assert (
        with_tick_pt({}, tick) == {}
    )  # a layer with no title size: a page kind not shown to hold one
    assert with_tick_pt({"text_pt": {"x_title": 36}}, {}) == {"text_pt": {"x_title": 36}}
    assert layer_tick_pt(b"\x00" * 100, 0, 100) == {}


def _figures(project: str) -> list[dict]:
    path = next(CORPUS.rglob(project), CORPUS / project)
    if not has_project(path):
        pytest.skip(f"{project} is not in the local corpus")
    return extract_figures_opju(Path(path).read_bytes())


@pytest.mark.realdata
@pytest.mark.parametrize("graph", ["Graph1", "Graph2", "Graph4"])
def test_the_xrd_legends_list_bicu_first_and_ticks_are_28_pt(graph: str) -> None:
    fig = next(f for f in _figures("XRD.opju") if f["name"] == graph and f.get("legend_labels"))
    assert fig["legend_order"] == [2, 1, 0]
    assert fig["text_pt"]["tick"] == 28 and fig["text_pt"]["x_title"] == 36


@pytest.mark.realdata
def test_a_legend_in_plot_order_has_no_order_and_ticks_follow_the_layer() -> None:
    fig = next(f for f in _figures("FTIR.opju") if f["name"] == "Graph3")
    assert "legend_order" not in fig
    fig = next(f for f in _figures("XRD.opju") if f["name"] == "Graph3")
    assert fig["text_pt"] == {"y_title": 16, "x_title": 16, "legend": 14, "tick": 14}
