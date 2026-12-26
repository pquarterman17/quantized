"""Single points with their own look in an ``.opju`` layer (F-1677, ``opju_special_points``)."""

from __future__ import annotations

import struct
from pathlib import Path
from typing import Any

import pytest

from origin_corpus import has_project
from origin_packing import pack_object
from quantized.io.origin_project.opju_plot_numbers import Key, number_plots
from quantized.io.origin_project.opju_second_axis import split_second_axis
from quantized.io.origin_project.opju_second_axis_fields import CURVE_FIELDS
from quantized.io.origin_project.opju_special_points import (
    NOT_DRAWN,
    TREATMENT,
    draw_special_points,
    note_special_points,
    special_points,
)

_AUTO = 0xFFFFFFF7
_RED = 0x010000FF


def _object(
    plot: int = 0,
    row: int = 1312,
    *,
    name: bytes = b"Style",
    hidden: bool = False,
    kind: int = 1,
    interior: int = 0,
    fill: int = _AUTO,
    symbol: int = _AUTO,
    line: int = _AUTO,
    size: int = 427,
) -> bytes:
    head = bytearray(159)
    head[2] = 71
    head[40] = 0xD0 if hidden else 0xC0
    head[70 : 70 + len(name)] = name
    head[113] = 0x28
    body = bytearray(size)
    struct.pack_into("<II", body, 0, plot, row)
    body[14], body[15] = kind, interior
    struct.pack_into("<H", body, 16, 9000)
    for off, value in ((258, fill), (262, symbol), (318, line)):
        struct.pack_into("<I", body, off, value)
    return b"\x0a" + pack_object(bytes(head))[0] + b"\x0a" + pack_object(bytes(body))[0] + b"\x0a"


def _line(y: str = "C", **more: Any) -> dict[str, Any]:
    base = {"book": "Book1", "x": "A", "y": y, "xRecorded": True, "style": "line"}
    return {**base, "color": "#FF0000", "lineWidth": 4.0, **more}


def _figure(b: bytes, *curves: dict[str, Any], **more: Any) -> dict[str, Any]:
    kept = [dict(c) for c in curves]
    note = note_special_points(b, 0, len(b), range(len(kept)), [], kept)
    return draw_special_points([{"curves": kept, **more, **note}])[0]


@pytest.mark.parametrize("name", [b"Style", b"Style1", b"Style12"])
@pytest.mark.parametrize("size", [427, 431])
def test_the_object_names_the_plot_and_the_worksheet_row(name: bytes, size: int) -> None:
    b = _object(3, 1312, name=name, size=size)
    (point,) = special_points(b, 0, len(b))
    assert point is not None and point[:3] == (3, 1312, False)


def test_a_point_on_a_line_becomes_a_mark_of_one_row() -> None:
    fig = _figure(_object(1), _line("B"), _line("C", yOffset=5.0))
    assert fig["curves"][:2] == [_line("B"), _line("C", yOffset=5.0)]
    assert fig["curves"][2] == {
        "book": "Book1", "x": "A", "y": "C", "xRecorded": True, "yOffset": 5.0,
        "style": "scatter", "symbol": "square", "symbolSize": 18.0, "color": "#FF0000",
        "markerFill": "solid", "rows": {"from": 1312, "to": 1312},
    }  # fmt: skip
    assert fig["legend_unlisted"] == [2] and NOT_DRAWN not in fig


def test_every_key_of_a_curve_says_what_a_mark_does_with_it() -> None:
    """A copied curve lost ``secondY`` because the list of copied keys did not know it."""
    assert set(TREATMENT) == set(CURVE_FIELDS)


def test_the_mark_of_a_right_axis_curve_stays_on_the_right_axis() -> None:
    more = {
        "name": "Graph1", "layer": 1, "x_from": 0, "x_to": 10, "x_log": False,
        "y_from": 0, "y_to": 10, "y_log": False,
        "frame": {"left": 0, "right": 100, "top": 0, "bottom": 100},
        "second_y": {"from": 0, "to": 1000, "step": 100, "log": False},
    }  # fmt: skip
    fig = _figure(_object(1, 3), _line("B"), _line("C", secondY=True), **more)
    left, right = split_second_axis([fig])
    assert [(c["y"], c.get("rows")) for c in left["curves"]] == [("B", None)]
    assert [(c["y"], c.get("rows")) for c in right["curves"]] == [
        ("C", None),
        ("C", {"from": 3, "to": 3}),
    ]
    assert right["y_to"] == 1000 and right["legend_unlisted"] == [1]


def test_what_a_mark_leaves_to_its_line_is_not_drawn_twice() -> None:
    fig = _figure(_object(), _line(yErr="E", errBand=True, dropLines="vertical", connect="spline"))
    assert not {"yErr", "errBand", "dropLines", "connect"} & set(fig["curves"][1])


def test_a_mark_is_never_the_plot_a_band_fills_to() -> None:
    fill = {"above": "#FF0000", "below": "#FF0000", "alpha": 0.5, "offset": 1}
    assert len(_figure(_object(), _line(), _line("D", fillBetween=fill))["curves"]) == 2
    named = {**fill, "partner": {"book": "Book1", "y": "C"}}
    assert len(_figure(_object(), _line(), _line("D", fillBetween=named))["curves"]) == 3


def test_the_mark_joins_the_curves_the_legend_already_leaves_out() -> None:
    fig = _figure(_object(), _line(), _line("D"), legend_unlisted=[1])
    assert fig["legend_unlisted"] == [1, 2]


@pytest.mark.parametrize(
    ("symbol", "line", "colour"),
    [(_AUTO, _AUTO, "#FF0000"), (0x01FF0000, _RED, "#0000FF"), (_AUTO, 0x0100FF00, "#00FF00")],
)
def test_the_marks_colour_is_its_own_then_its_lines_then_the_plots(
    symbol: int, line: int, colour: str
) -> None:
    fig = _figure(_object(symbol=symbol, line=line), _line())
    assert fig["curves"][1]["color"] == colour


def test_a_hidden_point_is_neither_drawn_nor_named() -> None:
    b = _object(hidden=True)
    assert note_special_points(b, 0, len(b), [0], [], [_line()]) == {}
    assert _figure(b, _line()) == {"curves": [_line()]}


@pytest.mark.parametrize(
    "curve",
    [
        _line(style="scatter"),  # drawn already, with the look of its curve
        _line(style="line_symbol"),
        _line(rowFilter={"column": "B"}),
        _line(rows={"from": 0, "to": 100}),  # Origin plots other rows
        _line(plotType="stacked_area"),  # drawn on top of the plots before it
        _line(barStack=True),
        _line(xStart=1.0, xStep=2.0),
        _line(someKeyOfTomorrow=1),
        {k: v for k, v in _line().items() if k != "color"},
    ],
)
def test_a_point_that_is_not_proven_a_mark_is_named(curve: dict[str, Any]) -> None:
    assert _figure(_object(), curve) == {"curves": [curve], NOT_DRAWN: True}


@pytest.mark.parametrize("look", [{"interior": 1}, {"fill": _RED}, {"kind": 0}, {"kind": 99}])
def test_a_symbol_the_app_would_draw_differently_is_named(look: dict[str, int]) -> None:
    assert _figure(_object(**look), _line()) == {"curves": [_line()], NOT_DRAWN: True}


def test_a_plot_number_that_is_not_known_is_never_guessed() -> None:
    b = _object(plot=0)
    for numbers, left in (([], []), ([1], []), ([0, 1], [(0, {})])):
        curves = [_line()]
        assert note_special_points(b, 0, len(b), numbers, left, curves) == {NOT_DRAWN: True}
        assert curves == [_line()]


def test_an_object_whose_record_is_not_read_is_named() -> None:
    b = _object(size=400)
    assert list(special_points(b, 0, len(b))) == [None]
    assert note_special_points(b, 0, len(b), [0], [], [_line()]) == {NOT_DRAWN: True}


def test_plot_numbers_skip_a_false_match_before_the_first_plot() -> None:
    """``ResourceRatio`` ``Graph5``: counting it put each mark on the next curve."""
    plots = ["leading", Key(("Book1", "B", "")), Key(("Book1", "C", ""))]
    assert list(number_plots(plots, [], ["one", "two"], [_line("B"), _line("C")]).numbers) == [0, 1]
    # where the legend decides nothing the numbers are not known
    assert not number_plots(plots, [], ["one"], [_line("B"), _line("C")]).numbers


def _public(rel: str) -> Path | None:
    for ancestor in Path(__file__).resolve().parents:
        p = ancestor / "test-data" / "origin" / "public" / rel
        if p.is_file():
            return p
    return None


def _figures(rel: str) -> list[dict[str, Any]]:
    from quantized.io.origin_project import read_origin_books
    from quantized.io.origin_project.opju_figure_pipeline import opju_figures

    src = _public(rel)
    if src is None or not has_project(src):
        pytest.skip(f"{rel} not in the local public corpus")
    books = read_origin_books(src)
    return opju_figures(src.read_bytes(), books, books[0])[0]


@pytest.mark.realdata
def test_realdata_each_mark_sits_on_its_own_curve() -> None:
    """Origin (COM): plot 1 has a square, plot 2 an up triangle and plot 3 a circle."""
    rel = "zqh-ynu_008_Experiment/ExperimentsData/testSearchMethod/ResourceRatio.opju"
    figs = {f["name"]: f for f in _figures(rel)}
    curves = figs["Graph5"]["curves"]
    marks = {c["y"]: c for c in curves[3:]}
    lines = {c["y"]: c for c in curves[:3]}
    assert [(y, marks[y]["symbol"]) for y in lines] == [
        ("C", "square"), ("F", "triangle"), ("G", "circle"),
    ]  # fmt: skip
    for y, mark in marks.items():
        assert mark["color"] == lines[y]["color"]
        assert mark["rows"]["from"] == mark["rows"]["to"]
    assert figs["Graph5"]["legend_unlisted"] == [3, 4, 5]
    relaxed = figs["G_RP_result_relaxed_2501"]["curves"]  # its second such point is hidden
    assert [c["symbol"] for c in relaxed if c.get("rows")] == ["triangle"]


@pytest.mark.realdata
def test_realdata_points_of_a_scatter_plot_are_named() -> None:
    figs = {f["name"]: f for f in _figures("SerialCore_MassInequality/CompareRc.opju")}
    assert figs["Graph2"][NOT_DRAWN] is True
    assert not any(c.get("rows") for c in figs["Graph2"]["curves"])
