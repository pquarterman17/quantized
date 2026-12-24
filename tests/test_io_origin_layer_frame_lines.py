"""The sides of a plot box that the layer's frame or an opposite line draws (F-1531)."""

from __future__ import annotations

from typing import Any

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.layer_frame_lines import (
    FRAME_RECORD,
    lend_box_sides,
    with_box_lines,
)

OPEN: dict[str, Any] = {"axis_sides": ["bottom", "left"], "minor_ticks": {"x": 1}}


def _layer(frame: int = 0, x: int = 0, y: int = 0) -> bytes:
    b = bytearray(FRAME_RECORD)
    b[138], b[45], b[88] = frame, x, y
    return bytes(b)


def test_a_layer_without_the_switches_keeps_the_sides_its_axes_draw() -> None:
    assert with_box_lines(OPEN, _layer(frame=0xF7, x=0xBF, y=0xBF)) == OPEN  # every other bit


@pytest.mark.parametrize("layer", [_layer(frame=0x08), _layer(x=0x40, y=0x40)])
def test_the_frame_and_the_opposite_lines_close_the_box_without_ticks(layer: bytes) -> None:
    assert with_box_lines(OPEN, layer) == {
        "minor_ticks": {"x": 1},
        "tick_sides": {"x": {"ticks": False}, "y": {"ticks": False}},
    }


def test_one_opposite_line_draws_one_side() -> None:
    got = with_box_lines(OPEN, _layer(x=0x40))
    assert got["axis_sides"] == ["bottom", "top", "left"]
    assert got["tick_sides"] == {"x": {"ticks": False}}


def test_a_framed_layer_whose_axis_is_off_has_the_line_and_no_ticks() -> None:
    got = with_box_lines({"axis_sides": ["left"]}, _layer(frame=0x08))
    assert "axis_sides" not in got
    assert got["tick_marks"] == {"x": {"major": "none", "minor": "none"}}
    assert got["tick_sides"] == {"y": {"ticks": False}}


def test_an_opposite_line_of_an_axis_that_is_not_shown_claims_nothing() -> None:
    assert with_box_lines({"axis_sides": ["left"]}, _layer(x=0x40)) == {"axis_sides": ["left"]}


@pytest.mark.parametrize("layer", [None, b"\0" * 100])
def test_a_layer_whose_record_is_not_proven_keeps_the_apps_own_box(layer: bytes | None) -> None:
    assert with_box_lines(OPEN, layer) == {"minor_ticks": {"x": 1}}


def test_a_layer_that_draws_all_four_axes_is_left_alone() -> None:
    flags = {"tick_sides": {"x": {"ticks": True}}}
    assert with_box_lines(flags, _layer(frame=0x08)) == flags


FRAME = {"left": 1, "top": 2, "right": 3, "bottom": 4}


def _fig(layer: int, curves: int, sides: list[str] | None, frame: Any = FRAME) -> dict[str, Any]:
    fig = {"name": "Graph1", "layer": layer, "curves": [{}] * curves, "frame": frame}
    return fig if sides is None else {**fig, "axis_sides": sides}


def test_an_empty_layer_over_the_frame_lends_its_sides() -> None:
    main, empty = _fig(1, 2, ["bottom", "left"]), _fig(2, 0, ["top", "right"])
    got = lend_box_sides([main, empty])
    assert "axis_sides" not in got[0] and got[1] == empty
    assert got[0]["tick_sides"] == {"x": {"ticks": False}, "y": {"ticks": False}}
    unproven = lend_box_sides([main, _fig(2, 0, None)])[0]
    assert "axis_sides" not in unproven  # the box stays as the app draws it
    top = lend_box_sides([main, _fig(2, 0, ["top"])])[0]
    assert top["axis_sides"] == ["bottom", "top", "left"]


def test_a_layer_with_plots_or_another_frame_lends_nothing() -> None:
    main = _fig(1, 2, ["bottom", "left"])
    for other in (_fig(2, 1, ["top"]), _fig(2, 0, ["top"], {**FRAME, "left": 9})):
        assert lend_box_sides([main, other]) == [main, other]


@pytest.mark.realdata
def test_realdata_pages_that_origin_frames_and_pages_it_leaves_open() -> None:
    """Origin's format tree: the plugin demo has ``ShowFrame`` and both opposite lines on (its
    ``showAxes`` say two sides, its picture is boxed); PerceivedRisk Graph21C has neither."""
    from quantized.io.origin_project.figures_opju import extract_figures_opju

    root = origin_corpus_dir()
    framed = sorted(root.rglob("origin-plugin-demo.opju"))
    opened = sorted(root.rglob("PerceivedRiskandPrediction.opju"))
    if not framed or not opened:
        pytest.skip("public projects not in the corpus")
    demo = extract_figures_opju(framed[0].read_bytes())[0]
    assert "axis_sides" not in demo
    assert demo["tick_sides"] == {"x": {"ticks": False}, "y": {"ticks": False}}
    figs = {f["name"]: f for f in extract_figures_opju(opened[0].read_bytes())}
    assert figs["Graph21C"]["axis_sides"] == ["bottom", "left"]
