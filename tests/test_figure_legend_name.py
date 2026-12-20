"""A curve whose name starts with an underscore is listed in the exported legend, as on screen."""

from __future__ import annotations

import sys
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_order import draw_legend, tag_series_slots
from quantized.calc.figure_page_shared import add_page_legend
from quantized.calc.figure_render import new_figure, render_scope

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402

X = [1.0, 2.0, 3.0, 4.0]
SERIES = [("_raw", [1.0, 3.0, 2.0, 4.0]), ("M", [2.0, 1.0, 3.0, 2.0])]


def _names(**kw: Any) -> list[str]:
    ov = {"legend": {"show": True, "loc": "upper left"}}
    with to.capture() as caps:
        assert render_figure(X, SERIES, fmt="png", overrides=ov, **kw)
    out: list[str] = []
    for ax in caps[-1][0].axes:
        if ax.get_legend() is not None:
            out += [t.get_text() for t in ax.get_legend().get_texts()]
    return out


@pytest.mark.parametrize(
    "kw",
    [
        {},
        {"y2_mask": [False, True]},
        {"x_fmt": {"breaks": [[2.2, 2.8]]}},
        {"series_styles": [{"type": "area", "fill": True}, {}]},
        {"series_styles": [{"type": "scatter"}, {"type": "bar"}]},
    ],
)
def test_the_name_is_listed_as_typed(kw: dict[str, Any]) -> None:
    assert sorted(_names(**kw)) == ["M", "_raw"]


def test_names_that_mean_no_name_stay_out() -> None:
    with render_scope():
        ax = new_figure(figsize=(3, 3), dpi=100).add_subplot()
        lines = [ax.plot(X, X, label=n)[0] for n in ("_nolegend_", "", "_raw")]
        lines.append(ax.plot(X, X)[0])  # matplotlib's own "_child3"
        tag_series_slots(lines)
        assert [t.get_text() for t in draw_legend(ax, {}, {}).get_texts()] == ["_raw"]


def test_the_shared_page_legend_lists_it_too() -> None:
    with render_scope():
        fig = new_figure(figsize=(5, 3), dpi=100)
        for k in range(2):
            ax = fig.add_subplot(1, 2, k + 1)
            tag_series_slots([ax.plot(X, X, label="_raw")[0]])
            draw_legend(ax, {}, {})
        assert add_page_legend(fig)
        assert [t.get_text() for t in fig.legends[0].get_texts()] == ["_raw"]


def test_facets_polar_and_bars_print_the_name_as_typed() -> None:
    from quantized.calc.figure_categorical import render_categorical_figure
    from quantized.calc.figure_facets import render_facets_figure
    from quantized.calc.figure_polar import render_polar_figure

    panel = {"label": "p", "x": X, "series": [{"label": n, "y": y} for n, y in SERIES]}
    with to.capture() as caps:
        assert render_facets_figure([panel], fmt="png")
        assert render_polar_figure(X, SERIES, fmt="png")
        assert render_categorical_figure(
            ["a", "b"], ["_raw", "M"], [[1.0, 2.0], [3.0, 4.0]], fmt="png"
        )
    assert len(caps) == 3
    for fig, *_ in caps:
        texts = fig.axes[0].get_legend().get_texts()
        assert [t.get_text() for t in texts] == ["_raw", "M"]


ROWS = [[0.2, 0.3, 0.5], [0.4, 0.3, 0.3], [0.6, 0.2, 0.2]]
VALUES = [[1.0, 2.0, 2.5, 3.0, 4.0], [2.0, 3.0, 3.5, 4.0, 6.0]]


def _drawn(draw: Callable[[], Any]) -> list[str]:
    with to.capture() as caps:
        assert draw()
    fig = caps[-1][0]
    found = [*fig.legends, *(ax.get_legend() for ax in fig.axes if ax.get_legend())]
    return [t.get_text() for leg in found for t in leg.get_texts()]


@pytest.mark.parametrize(
    ("kind", "kw"),
    [
        ("histogram", {}),
        ("histogram", {"dist2": {"cumulative": True}}),
        ("cdf", {}),
    ],
)
def test_statistics_plots_list_it(kind: str, kw: dict[str, Any]) -> None:
    from quantized.calc.figure_statplots import render_statplot_figure

    names = _drawn(
        lambda: render_statplot_figure(kind, VALUES, labels=["_raw", "M"], fmt="png", **kw)
    )
    assert names[:2] == ["_raw", "M"]


def test_ternary_lines_list_it_and_not_a_line_without_a_name() -> None:
    from quantized.calc.figure_ternary_paths import render_ternary_line_figure

    series = [("_raw", ROWS), ("", ROWS[::-1]), ("M", ROWS[:2])]
    assert _drawn(lambda: render_ternary_line_figure(series, fmt="png")) == ["_raw", "M"]


def test_the_side_legend_of_radar_and_smith_charts_lists_it() -> None:
    from quantized.calc.figure_side_legend import side_legend_layout

    with render_scope():
        fig = new_figure(figsize=(6, 4), dpi=100)
        ax = fig.add_subplot()
        for name in ("_raw", "M"):
            ax.plot(X, X, label=name)
        side_legend_layout(fig, ax, frameon=False, fontsize=9)
        assert [t.get_text() for t in fig.legends[0].get_texts()] == ["_raw", "M"]
