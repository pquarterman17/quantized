"""A turned figure (horizontal bars, X and Y exchanged): each axis stands on the other side, and
what the upright figure says about its sides, titles and top axis has to follow it there."""

from __future__ import annotations

from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.axis_top import apply_top_axis
from quantized.calc.figure import render_figure
from quantized.calc.figure_axis_titles import apply_axis_titles
from quantized.calc.figure_orient import TransposedAxes

X = np.arange(10.0) * 100
Y = np.cos(X / 300) + 2
BARS = [{"bars": "horizontal"}]


@pytest.fixture
def axes() -> Any:
    fig, ax = plt.subplots()
    yield fig, ax, TransposedAxes(ax)
    plt.close(fig)


def test_opposite_side_words_turn_with_the_axis(axes: Any) -> None:
    fig, ax, turned = axes
    turned.tick_params(axis="x", top=True, labeltop=True)  # X stands at the left now
    fig.canvas.draw()
    tick = ax.yaxis.get_major_ticks()[0]
    assert tick.label2.get_visible()
    assert tick.tick2line.get_visible()


@pytest.mark.parametrize("fmt", ["x", "y"])
def test_the_opposite_numbers_are_drawn_on_a_turned_figure(
    fmt: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    opposite = {"lines": {"opposite": {"line": True, "ticks": True, "labels": True}}}
    figs: list[Any] = []
    monkeypatch.setattr(
        "quantized.calc.figure.savefig_bytes",
        lambda fig, *a, **k: figs.append(fig) or b"",
    )
    render_figure(
        X, [("a", Y)], overrides={"exchange_xy": True},
        **{f"{fmt}_fmt": {"mode": "auto", "digits": 2, **opposite}},
    )
    ax = figs[0].axes[0]
    figs[0].canvas.draw()
    far = ax.yaxis if fmt == "x" else ax.xaxis  # X's other side is the right, Y's the top
    assert any(t.label2.get_visible() and t.label2.get_text() for t in far.get_major_ticks())


def test_a_top_axis_on_horizontal_bars_exports_on_the_right() -> None:
    top = {"kind": "linear", "factor": 2.0, "title": "Top"}
    assert render_figure(X, [("a", Y)], series_styles=BARS, x_fmt={"mode": "auto", "top": top})


def test_the_turned_top_axis_is_a_right_axis_reading_downward(axes: Any) -> None:
    fig, ax, turned = axes
    turned.plot(X, Y)
    turned._qz_top_title = {"color": "#008800", "offset": [40, 0]}
    sec = apply_top_axis(turned, {"kind": "linear", "factor": 2.0, "title": "Top"})
    fig.canvas.draw()
    label = sec.real.yaxis.label
    assert label.get_text() == "Top"
    assert label.get_rotation() == 270
    assert label.get_window_extent().x0 > ax.get_window_extent().x1
    assert len([t for t in sec.real.get_yticklabels() if t.get_text()]) > 2


def test_a_moved_title_is_not_moved_on_a_turned_figure(axes: Any) -> None:
    fig, ax, turned = axes
    turned.set_xlabel("Position")
    before = ax.yaxis.label.get_transform()
    apply_axis_titles(fig, {"x": turned}, {"x": {"offset": [80, 0], "bold": True}})
    assert ax.yaxis.label.get_transform() is before
    assert ax.yaxis.label.get_fontweight() == "bold"
    apply_axis_titles(fig, {"y": ax}, {"y": {"offset": [80, 0]}})  # upright: the move stands
    assert ax.yaxis.label.get_transform() is not before


def test_a_turned_title_given_an_angle_is_anchored_on_the_side_it_stands_on(axes: Any) -> None:
    fig, ax, turned = axes
    turned.plot(X, Y)
    turned.set_xlabel("Position (nm)")
    apply_axis_titles(fig, {"x": turned}, {"x": {"rotation": 0}})
    fig.canvas.draw()
    lo, hi = sorted(ax.get_ylim())
    numbers = min(
        t.get_window_extent().x0 for t in ax.get_yticklabels() if lo <= t.get_position()[1] <= hi
    )
    assert ax.yaxis.label.get_window_extent().x1 <= numbers


def test_the_second_y_title_of_an_exchanged_figure_lies_along_the_top(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    figs: list[Any] = []
    monkeypatch.setattr(
        "quantized.calc.figure.savefig_bytes",
        lambda fig, *a, **k: figs.append(fig) or b"",
    )
    render_figure(
        X, [("a", Y), ("b", X)], y2_mask=[False, True], y2_label="Beta current",
        overrides={"exchange_xy": True},
    )
    label = next(a.xaxis.label for a in figs[0].axes if a.get_xlabel() == "Beta current")
    assert label.get_rotation() == 0
