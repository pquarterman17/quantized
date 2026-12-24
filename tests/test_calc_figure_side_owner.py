"""The box of a double-Y figure has only the sides its axes leave on (F-1527).

A twin axes lies over the primary one with four spines of its own, so a side turned off on one was
drawn by the other: the canvas opened the box, the export did not. Sides are read off the picture.
"""

from __future__ import annotations

import io
import json
from pathlib import Path
from typing import Any

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402
from PIL import Image  # noqa: E402

from quantized.calc.figure import render_figure  # noqa: E402
from quantized.calc.figure_page import PagePanel, render_figure_page  # noqa: E402
from quantized.calc.figure_side_owner import hidden_sides, own_sides  # noqa: E402

AUTO = {"mode": "auto", "digits": 2}
NO_TICKS = {"major": {"dir": "none"}, "minor": {"dir": "none"}}
NEAR: dict[str, Any] = {**AUTO, "lines": {"line": {"show": False}, **NO_TICKS}}
FAR: dict[str, Any] = {**AUTO, "lines": {"opposite": {"line": False, "ticks": False}}}
BOTH: dict[str, Any] = {**AUTO, "lines": {**NEAR["lines"], **FAR["lines"]}}

X = np.arange(10.0)
# inside the box: no curve runs along an edge
SERIES = [("a", 2 + X), ("b", 40 - X), ("c", 5 + 2 * X)]
ALL = ["bottom", "left", "right", "top"]

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "origin_open_sides.json").read_text("utf-8")
)

CASES = [
    ({}, ALL),
    ({"x_fmt": FAR}, ["bottom", "left", "right"]),  # Absorption-D3 PBE0
    ({"x_fmt": FAR, "y_fmt": AUTO, "y2_fmt": NEAR}, ["bottom", "left"]),
    ({"y2_fmt": NEAR}, ["bottom", "left", "top"]),
    ({"y_fmt": NEAR, "y2_fmt": AUTO}, ["bottom", "right", "top"]),
    ({"x_fmt": BOTH, "y_fmt": NEAR, "y2_fmt": NEAR}, []),
    ({"x_fmt": {**NEAR, "offset": 8}, "y_fmt": NEAR, "y2_fmt": AUTO}, ["bottom", "right", "top"]),
]


def _sides(png: bytes) -> list[str]:
    """The sides of the one box in the picture that have a line."""
    dark = np.asarray(Image.open(io.BytesIO(png)).convert("L")).astype(int) < 130
    h, w = dark.shape
    rows, cols = np.flatnonzero(dark.mean(1) > 0.5), np.flatnonzero(dark.mean(0) > 0.5)
    found = {
        "bottom": rows[rows > h / 2], "left": cols[cols < w / 2],
        "right": cols[cols > w / 2], "top": rows[rows < h / 2],
    }
    return [side for side, at in found.items() if at.size]


def _rows(png: bytes) -> list[int]:
    """The full-width horizontal lines, one row each."""
    dark = np.asarray(Image.open(io.BytesIO(png)).convert("L")).astype(int) < 130
    at = np.flatnonzero(dark.mean(1) > 0.5)
    return [int(r) for i, r in enumerate(at) if i == 0 or r > at[i - 1] + 1]


@pytest.mark.parametrize(("fmts", "want"), CASES)
def test_a_figure_with_a_right_axis_has_the_sides_left_on(
    fmts: dict[str, Any], want: list[str]
) -> None:
    kw: dict[str, Any] = {"fmt": "png", "dpi": 90, "overrides": {"legend": {"show": False}}, **fmts}
    assert _sides(render_figure(X, SERIES[:2], y2_mask=[False, True], **kw)) == want


@pytest.mark.parametrize(("fmts", "want"), CASES)
def test_a_page_panel_with_a_right_axis_has_the_sides_left_on(
    fmts: dict[str, Any], want: list[str]
) -> None:
    panel = PagePanel(
        x=X, series=SERIES[:2], row=0, col=0, y2_mask=[False, True],
        overrides={"legend": {"show": False}}, **fmts,
    )
    assert _sides(render_figure_page([panel], rows=1, cols=1, fmt="png", dpi=90)) == want


@pytest.mark.parametrize("way", ["figure", "panel"])
@pytest.mark.parametrize("case", WIRE, ids=[c["name"] for c in WIRE])
def test_an_imported_double_y_graph_edited_in_the_axis_popup(
    case: dict[str, Any], way: str
) -> None:
    """The app's own requests (``frontend/src/lib/originOpenSides.wire.test.ts``): imported, both
    axes edited, exported alone and as one panel of a page. The box has the sides Origin draws."""
    kw = {"overrides": {"legend": {"show": False}}, "y2_mask": [False, True], **case[way]}
    if way == "figure":
        png = render_figure(X, SERIES[:2], fmt="png", dpi=90, **kw)
    else:
        panel = PagePanel(x=X, series=SERIES[:2], row=0, col=0, **kw)
        png = render_figure_page([panel], rows=1, cols=1, fmt="png", dpi=90)
    assert _sides(png) == case["sides"]


def test_a_turned_figure_turns_its_sides() -> None:
    """With X and Y exchanged the X axis stands on the left and Y2 along the top."""
    kw: dict[str, Any] = {
        "fmt": "png", "dpi": 90,
        "overrides": {"legend": {"show": False}, "exchange_xy": True},
    }
    png = render_figure(X, SERIES[:2], y2_mask=[False, True], x_fmt=FAR, **kw)
    assert _sides(png) == ["bottom", "left", "top"]
    png = render_figure(X, SERIES[:2], y2_mask=[False, True], y2_fmt=NEAR, **kw)
    assert _sides(png) == ["bottom", "left", "right"]


@pytest.mark.parametrize("moved", ["y_fmt", "y2_fmt"])
def test_a_turned_figure_keeps_the_frame_line_under_an_axis_moved_outward(moved: str) -> None:
    """Y stands along the bottom and Y2 along the top: moved 10 pt, each leaves the box its line."""
    kw: dict[str, Any] = {
        "dpi": 90, "overrides": {"legend": {"show": False}, "exchange_xy": True}, "x_fmt": FAR,
    }
    fig = render_figure(X, SERIES[:2], y2_mask=[False, True], fmt="png", **kw)
    png = render_figure(X, SERIES[:2], y2_mask=[False, True], fmt="png",
                        **{**kw, moved: {**AUTO, "offset": 10}})
    assert len(_rows(png)) == len(_rows(fig)) + 1
    assert _sides(png) == _sides(fig)  # and no line appears on a side that is off


def test_the_twin_of_a_third_y_axis_closes_nothing() -> None:
    kw: dict[str, Any] = {"fmt": "png", "dpi": 90, "overrides": {"legend": {"show": False}}}
    extra = [{"mask": [False, False, True], "label": "c"}]
    png = render_figure(X, SERIES, y2_mask=[False, True, False], extra_y=extra, x_fmt=FAR, **kw)
    assert _sides(png) == ["bottom", "left", "right"]


def test_a_figure_with_no_side_off_is_not_touched() -> None:
    fig, ax = plt.subplots()
    ax2 = ax.twinx()
    try:
        styled = {**AUTO, "lines": {"line": {"width": 2.0}, "opposite": {"line": True}}}
        off = hidden_sides(styled, AUTO, None, has_y2=True)
        own_sides(ax, ax2, [], off, has_y2=True)
        assert off == set()
        assert all(s.get_visible() for a in (ax, ax2) for s in a.spines.values())
    finally:
        plt.close(fig)


def test_the_rule_is_the_canvas_one() -> None:
    """``frontend/src/lib/axisFrameSides.test.ts``: a crossing axis keeps its look, a top axis its
    side, an axis moved outward the box's line, and the right side is Y2's when there is one."""
    assert hidden_sides(BOTH, BOTH, None, has_y2=False) == set(ALL)
    assert hidden_sides({**BOTH, "cross": 0}, {**NEAR, "offset": 5}, None, has_y2=False) == set()
    assert hidden_sides({**FAR, "top": {"kind": "scale"}}, None, None, has_y2=False) == set()
    assert hidden_sides(None, FAR, None, has_y2=True) == set()
    assert hidden_sides(None, None, NEAR, has_y2=True) == {"right"}
