"""A plot that draws neither line nor symbol is left out (F-1032); drop lines are drawn.

F-1040 (``.opj``) and F-1068 (``.opju``).

Synthetic records show the shape (line + symbol, connect byte 17 = 0, symbols hidden; byte 28 = 1
for vertical drop lines). The ``realdata`` anchors are Tsui ``XRD1`` layers 5 and 6, whose plots
Origin draws as drop-line sticks only (COM: ``get %C -lv`` = 1, ``-l`` = 0, shape 0), and
``XRD3`` Graph4 layer 1, a scatter with drop lines that stays drawn.
"""

from __future__ import annotations

import pytest

from origin_corpus import origin_corpus_dir
from quantized.io.origin_project.curve_style_drawless import (
    NO_LINE_NO_SYMBOL,
    drawless_reason,
    has_drop_lines,
    with_drop_lines,
)


def _record(*, style: int = 0xCA, connect: int = 0, size500: int = 0, drop: int = 0) -> bytes:
    rec = bytearray(519)
    rec[76] = style
    rec[17] = connect
    rec[25:27] = size500.to_bytes(2, "little")
    rec[23] = 1  # a real symbol shape
    rec[28] = drop
    return bytes(rec)


def test_a_plot_with_only_drop_lines_is_kept_in_both_containers() -> None:
    """Its sticks are the picture (an ``.opju`` record is the same 519 bytes): no omission."""
    assert drawless_reason(_record(drop=1)) == ""
    assert drawless_reason(_record()) == NO_LINE_NO_SYMBOL  # nothing: out


def test_the_drop_line_flag_is_bit_zero_of_byte_28() -> None:
    """Origin 2026b specimens saved as ``.opju`` (``-lv`` / ``-lh``): vertical 1, horizontal 4,
    both 5; the corpus ``.opju`` also holds 2 and 3 with ``-lv`` 0 and 1."""
    assert [has_drop_lines(_record(drop=d)) for d in (0, 1, 2, 3, 4, 5)] == [
        False,
        True,
        False,
        True,
        False,
        True,
    ]
    assert not has_drop_lines(None)
    assert not has_drop_lines(b"\x00" * 20)


def _with_width(rec: bytes, width500: int) -> bytes:
    b = bytearray(rec)
    b[282:284] = width500.to_bytes(2, "little")
    return bytes(b)


def test_a_stick_only_plot_becomes_a_drops_series() -> None:
    curve = {"style": "line", "lineWidth": 3.0, "symbol": "circle", "color": "#008000"}
    out = with_drop_lines(curve, _with_width(_record(drop=1), 3000))
    assert out == {"style": "drops", "color": "#008000", "dropLines": "vertical", "dropWidth": 3}


def test_a_scatter_with_drop_lines_keeps_its_symbols_and_gains_sticks() -> None:
    curve = {"style": "scatter", "symbol": "circle", "symbolSize": 9.0}
    out = with_drop_lines(curve, _with_width(_record(style=0xC9, drop=1, size500=4500), 4000))
    assert out == {**curve, "dropLines": "vertical", "dropWidth": 4}


@pytest.mark.parametrize("width", [0, 3500, 40000])
def test_an_unproven_stick_width_is_not_read(width: int) -> None:
    out = with_drop_lines({"style": "scatter"}, _with_width(_record(style=0xC9, drop=1), width))
    assert out == {"style": "scatter", "dropLines": "vertical"}


@pytest.mark.parametrize(
    "rec", [None, _record(style=0xC9), _record(style=0xC9, drop=4), _record(style=0xC9, drop=2)]
)
def test_no_drop_lines_leaves_the_curve_alone(rec: bytes | None) -> None:
    curve = {"style": "scatter"}
    assert with_drop_lines(curve, rec) == curve


def test_horizontal_plus_vertical_drop_lines_draw_the_vertical_ones() -> None:
    out = with_drop_lines({"style": "scatter"}, _record(style=0xC9, drop=5))
    assert out == {"style": "scatter", "dropLines": "vertical"}


def test_a_plain_line_plot_without_a_connect_is_sticks_only_when_it_has_drop_lines() -> None:
    """``reference_opju/XRD.opju`` layer 2: a Line plot (0xC8), connect 0, drop lines on (COM
    ``-l`` 0, ``-lv`` 1): sticks alone. The same record without drop lines is not claimed."""
    curve = {"style": "line", "color": "#80c000", "lineWidth": 1.0}
    out = with_drop_lines(dict(curve), _record(style=0xC8, drop=1))
    assert out == {"style": "drops", "color": "#80c000", "dropLines": "vertical"}
    assert with_drop_lines(dict(curve), _record(style=0xC8, connect=1, drop=1))["style"] == "line"
    assert with_drop_lines(dict(curve), _record(style=0xC8)) == curve


def test_a_column_plot_carries_no_drop_lines() -> None:
    curve = {"plotType": "column"}
    assert with_drop_lines(curve, _record(drop=1)) == curve


def test_no_line_and_no_symbol_without_drop_lines() -> None:
    assert drawless_reason(_record()) == NO_LINE_NO_SYMBOL
    # horizontal drop lines (byte 28 = 4) are not drawn here: the plot still draws nothing
    assert drawless_reason(_record(drop=4)) == NO_LINE_NO_SYMBOL


@pytest.mark.parametrize(
    "rec",
    [
        _record(connect=1),  # a line joins the points
        _record(size500=4500),  # a symbol is drawn
        _record(style=0xC9, drop=1),  # a scatter keeps its symbols
        _record(style=0xC8, drop=1),
    ],
)
def test_a_plot_that_draws_something_is_kept(rec: bytes) -> None:
    assert drawless_reason(rec) == ""


def test_no_record_or_a_short_one_is_kept() -> None:
    assert drawless_reason(None) == ""
    assert drawless_reason(b"\x00" * 20) == ""


@pytest.mark.realdata
def test_xrd1_stick_panels_import_as_drop_line_series() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD1.opj"))
    if not hits:
        pytest.skip("XRD1 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = {
        f["layer"]: (
            [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]],
            [o["reason"] for o in f.get("curve_sheet_omitted", [])],
        )
        for f in payload["figures"]
    }
    assert seen == {
        4: ([("N", "line", None)], []),
        5: ([("J", "drops", "vertical")], []),
        6: ([("L", "drops", "vertical")], []),
    }


@pytest.mark.realdata
def test_a_scatter_with_drop_lines_draws_symbols_and_sticks() -> None:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob("XRD3.opj"))
    if not hits:
        pytest.skip("XRD3 not in the corpus")
    payload, _ = _import_with_books(hits[0])
    seen = [
        (f["layer"], [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]])
        for f in payload["figures"]
    ]
    assert seen == [
        (1, [("B", "scatter", "vertical")]),
        (2, [("F", "line", None)]),
    ]


def _opju_figures(name: str, parent: str) -> list[dict]:
    from quantized.routes.parsers import _import_with_books

    hits = sorted(origin_corpus_dir().rglob(f"{parent}/{name}")) or sorted(
        p for p in origin_corpus_dir().rglob(name) if parent in str(p)
    )
    if not hits:
        pytest.skip(f"{name} not in the corpus")
    payload, _ = _import_with_books(hits[0])
    figures: list[dict] = payload["figures"]
    return figures


@pytest.mark.realdata
def test_an_opju_stick_pattern_draws_its_sticks_alone() -> None:
    """``reference_opju/XRD.opju`` Graph2 / Graph4 layer 2 (COM: ``-lv`` 1, ``-l`` 0, ``-lvw`` 3):
    a plain Line plot with no connect, whose only picture is its drop lines. Layer 1's three
    line plots (COM ``-lv`` 0, ``-l`` 1) keep their line and gain no sticks."""
    figs = _opju_figures("XRD.opju", "reference_opju")
    seen = {
        (f["name"], f["layer"]): [(c["y"], c["style"], c.get("dropLines")) for c in f["curves"]]
        for f in figs
        if f["name"] in ("Graph2", "Graph4")
    }
    assert seen[("Graph2", 2)] == [("I", "drops", "vertical")]
    assert seen[("Graph4", 2)] == [("H", "drops", "vertical")]
    assert all(s == "line" and d is None for _y, s, d in seen[("Graph2", 1)])


@pytest.mark.realdata
def test_an_opju_spline_with_drop_lines_keeps_its_line_and_gains_sticks() -> None:
    """``hyperspectral.opju`` Graph2 layer 1 (COM ``-lv`` 1, ``-l`` 9 spline): line plus sticks;
    Graph4 plots the same columns with ``-lv`` 0 and gets none."""
    figs = _opju_figures("hyperspectral.opju", "Raw and Analyzed")
    by = {f["name"]: f for f in figs if f["layer"] == 1 and f["name"] in ("Graph2", "Graph4")}
    assert [c.get("dropLines") for c in by["Graph2"]["curves"]] == ["vertical"] * 2
    assert all(c["style"] != "drops" for c in by["Graph2"]["curves"])
    assert all("dropLines" not in c for c in by["Graph4"]["curves"])
