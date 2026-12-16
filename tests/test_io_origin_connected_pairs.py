"""A box layer that joins its rows' points, dots only, opens as a paired plot (F-1236).

Synthetic streams pin the connect-line reader (``opju_box_connect_line``) and the restore rules
(``opju_connected_pairs``); the ``realdata`` anchors read the Degree-of-impact project
(``zihaonian_MCM``): Graph1 is restored with Origin's own squares, black 1 pt line and default
legend; Graph306 (per-row colour MAP), Graph125 (automatic line colour), the box pages and the
column chart beside Graph306 layer 1 keep exactly what they had.
"""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any

import pytest

import quantized.io.origin_project.opju_connected_pairs as cp
from quantized.io.origin_project.opju_box_connect_line import connect_line, layer_connect_lines
from quantized.io.origin_project.opju_pair_look import CAPTION, FIRST, LOOK, REST, keep_captions

_NAME = b"S_HISTOGRAM" + b"A" * 32


def _object(colour: int, width500: int, dash: int, flags: int = 0x34) -> bytes:
    """A ``_HISTOGRAM`` object whose stream holds the connect line then the flag block."""
    pre = struct.pack("<IHB", colour, width500, dash) + b"\x00" * 8  # 15 bytes before ``01 3c``
    body = pre + b"\x01\x3c" + bytes([flags]) + b"\x00\x00\x00\x03\x00\x00\x00\x00" + b"\x80\x3f"
    toks = b"\x01\x58\x80" + b"\x09" + b"\x98\x03\x40\xb3\x30\x03\x00\x00\x06" + bytes([len(body)])
    toks += body
    return _NAME + b"\x04\x01\x11\x00<OriginStorage/>\x00\x00\x0a" + bytes([len(toks)]) + toks


@pytest.mark.parametrize(
    "colour,width,dash,want",
    [
        (0, 500, 0, {"width": 1.0, "color": "#000000"}),  # Graph1: palette index 0, 1 pt
        (0x01_10_20_30, 1250, 0, {"width": 2.5, "color": "#302010"}),  # direct 0x01BBGGRR
        (0xFFFFFFF7, 1000, 0, None),  # automatic (Graph125): the group's colour, Origin-side
        (0x00080066, 750, 0, None),  # a colour map (Graph306 layer 1)
        (0, 500, 2, None),  # a dashed line
        (0, 0, 0, None),  # no width
        (0, 6000, 0, None),  # 12 pt: outside the app's range
    ],
)
def test_connect_line_reader(
    colour: int, width: int, dash: int, want: dict[str, Any] | None
) -> None:
    assert connect_line(_object(colour, width, dash), 1) == want


def test_a_stream_too_short_for_the_line_gives_nothing() -> None:
    assert connect_line(b"S_HISTOGRAM" + b"\x00" * 600, 1) is None


def test_the_head_plot_of_a_layer_decides_the_line() -> None:
    page = (
        b"_BCO2"
        + _object(0, 500, 0)
        + _object(0xFFFFFFF7, 500, 0)
        + b"_BCO2"
        + _object(0xFFFFFFF7, 500, 0)
    )
    assert layer_connect_lines(page) == [{"width": 1.0, "color": "#000000"}, None]


# ---- the restore rules ------------------------------------------------------------------------


def _look(letter: str, colour: str = "#515151", **extra: Any) -> dict[str, Any]:
    return {
        "book": "Book1", "x": "", "y": letter, "symbol": "square", "symbolSize": 8.0,
        "color": colour, "boxEdge": colour, "plotType": "box",
        CAPTION: f"%({ord(letter) - 66})", **extra,
    }  # fmt: skip


def _note(letter: str, reason: str, colour: str) -> dict[str, Any]:
    return {
        "book": "Book1", "x": "C", "y": letter, "recorded": "Book1", "reason": reason,
        LOOK: _look(letter, colour),
    }  # fmt: skip


def _fig(**over: Any) -> dict[str, Any]:
    notes = [
        _note("C", FIRST, "#515151"),
        _note("D", REST, "#F14040"),
        _note("E", REST, "#1A6FDF"),
    ]
    fig = {"name": "Graph1", "layer": 1, "curves": [], "curve_sheet_omitted": notes, "y_title": ""}
    return {**fig, **over}


_GOOD = ([{"connect_data": True, "box_type": 1}], [{"width": 1.0, "color": "#000000"}])


def _restore(figs: list[dict[str, Any]], page: Any = _GOOD) -> list[dict[str, Any]]:
    orig = cp._page
    cp._page = lambda _b, _n: page  # type: ignore[assignment]
    try:
        return cp.restore_connected_pairs(figs, b"")
    finally:
        cp._page = orig  # type: ignore[assignment]


def test_the_exact_shape_becomes_one_paired_plot_with_each_columns_own_marker() -> None:
    (f,) = _restore([_fig()])
    assert [(c["y"], c["plotType"], c["symbol"], c["color"]) for c in f["curves"]] == [
        ("C", "paired", "square", "#515151"),
        ("D", "paired", "square", "#F14040"),
        ("E", "paired", "square", "#1A6FDF"),
    ]
    assert all("boxEdge" not in c and CAPTION not in c and c["x"] == "" for c in f["curves"])
    assert f["curve_sheet_omitted"] == []
    assert f["pair_line"] == {"width": 1.0, "color": "#000000"}
    assert f["y_title"] == "%(?Y)"  # Origin's automatic title: resolved from the first column


def test_a_title_the_file_states_or_hides_is_kept() -> None:
    (a,) = _restore([_fig(y_title="Score")])
    (b,) = _restore([_fig(y_title_hidden=True)])
    assert a["y_title"] == "Score"
    assert b["y_title"] == ""


@pytest.mark.parametrize(
    "page",
    [
        ([{"connect_data": True, "box_type": 0}], _GOOD[1]),  # not dots only
        ([{"box_type": 1}], _GOOD[1]),  # the switch is off
        (_GOOD[0], [None]),  # an automatic / map / dashed line: unproven
        None,  # the page's blocks do not read
    ],
)
def test_anything_else_keeps_its_omission_and_drops_the_transient_key(page: Any) -> None:
    (f,) = _restore([_fig()], page)
    assert f["curves"] == [] and [n["reason"] for n in f["curve_sheet_omitted"]] == [
        FIRST,
        REST,
        REST,
    ]
    assert all(LOOK not in n for n in f["curve_sheet_omitted"])


def test_a_marker_the_app_does_not_draw_keeps_the_omission() -> None:
    fig = _fig()
    fig["curve_sheet_omitted"][1][LOOK]["symbol"] = "star"
    (f,) = _restore([fig])
    assert f["curves"] == []


def test_other_omission_shapes_are_untouched() -> None:
    fig = _fig()
    fig["curve_sheet_omitted"][2]["reason"] = "x_token_differs"
    (f,) = _restore([fig])
    assert f["curves"] == [] and len(f["curve_sheet_omitted"]) == 3
    one = _fig()
    one["curve_sheet_omitted"] = one["curve_sheet_omitted"][:1]  # a lone column is no pair
    (g,) = _restore([one])
    assert g["curves"] == []


def test_a_figure_that_draws_is_left_alone() -> None:
    f = {"name": "Graph2", "layer": 1, "curves": [{"book": "B", "x": "A", "y": "B"}]}
    assert _restore([f]) == [f]


def test_captions_are_kept_with_the_look_of_their_plot() -> None:
    notes = [(0, {"reason": FIRST, LOOK: {"y": "C"}}), (1, {"reason": "other"})]
    keep_captions(notes, ["%(1)", "%(2)"])
    assert notes[0][1][LOOK][CAPTION] == "%(1)" and LOOK not in notes[1][1]


# ---- the corpus -------------------------------------------------------------------------------

_DEGREE = (
    "origin/public/zihaonian_MCM/paper_chart/"
    "Degree of impact of single stock commission changes on final returns.opju"
)


@pytest.mark.realdata
def test_realdata_degree_graph1_opens_as_origins_connected_pair(corpus_dir: Path) -> None:
    from test_io_origin_opju_x_free_plots import _import

    figs, _books = _import(corpus_dir, _DEGREE)
    (g1,) = [f for f in figs if f["name"] == "Graph1"]
    assert [(c["y"], c["plotType"], c["symbol"], c["color"]) for c in g1["curves"]] == [
        ("C", "paired", "square", "#515151"),
        ("D", "paired", "square", "#F14040"),
        ("E", "paired", "square", "#1A6FDF"),
    ]
    assert g1["pair_line"] == {"width": 1.0, "color": "#000000"}
    assert g1["y_title"] == "Therapy Period 1" and g1["tick_labels_hidden"] == ["x"]
    assert g1["curve_sheet_omitted"] == [] and g1.get("show_legend") is not False
    for f in figs:  # the transient key is gone from every figure
        assert all(LOOK not in n for n in f.get("curve_sheet_omitted") or [])


@pytest.mark.realdata
def test_realdata_degree_pages_that_stay_out(corpus_dir: Path) -> None:
    """Graph306 layer 1 (a colour MAP, per-row colours and a row-label legend) and layer 2 (the
    column chart) keep their omission; Graph125's automatic line colour is not drawn from."""
    from test_io_origin_opju_x_free_plots import _import

    figs, _books = _import(corpus_dir, _DEGREE)
    for f in (f for f in figs if f["name"] == "Graph306"):
        assert f["curves"] == [] and "pair_line" not in f
        assert [n["reason"] for n in f["curve_sheet_omitted"]] == [FIRST, REST, REST]
    for f in (f for f in figs if f["name"] in ("Graph124", "Graph2", "Graph125")):
        assert not any(c.get("plotType") == "paired" for c in f["curves"]) and "pair_line" not in f
