"""A legend placed by hand starts from the columns, and the width, it had on screen."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.legend import Legend

from quantized.app import create_app
from quantized.calc.figure import render_figure
from quantized.calc.figure_page import PagePanel, render_figure_page
from quantized.calc.figure_polar import render_polar_figure
from quantized.routes.export_figures_polar import PolarLegendSpec

X = np.linspace(0.0, 10.0, 60)
SHORT = [(f"c{i}", np.sin(X + i) + 2) for i in range(12)]
LONG = [(f"a long measured channel name {i}", np.sin(X + i) + 2) for i in range(4)]
HAND = {"show": True, "loc": "axes", "anchor": [0.02, 0.98], "pin": [0, 1]}


@pytest.fixture
def drawn(monkeypatch: pytest.MonkeyPatch) -> list[dict[str, Any]]:
    """Every first legend drawn: columns, text size, sizes against its frame, names on the page."""
    seen: list[dict[str, Any]] = []
    original = Legend.draw

    def draw(self: Legend, renderer: Any) -> None:
        original(self, renderer)
        box = self.get_window_extent(renderer)
        frame, page = self.axes.get_window_extent(renderer), self.figure.bbox
        names = [t.get_window_extent(renderer) for t in self.get_texts()]
        seen.append(
            {
                "columns": self._ncols,
                "size": float(self._fontsize),
                "width": box.width / frame.width,
                "left": (box.x0 - frame.x0) / frame.width,
                "right": (box.x1 - frame.x0) / frame.width,
                "whole": sum(
                    b.x0 >= -0.5 and b.y0 >= -0.5 and b.x1 <= page.x1 + 0.5
                    and b.y1 <= page.y1 + 0.5
                    for b in names
                ),
            }
        )

    draw._supports_rasterization = True  # type: ignore[attr-defined]
    monkeypatch.setattr(Legend, "draw", draw)
    return seen


def _draw(polar: bool, legend: dict[str, Any], series: Any) -> None:
    if polar:
        theta = np.linspace(0.0, 360.0, len(X))
        render_polar_figure(theta, series, legend=legend, width_in=7.0, height_in=4.5)
    else:
        render_figure(X, series, overrides={"legend": legend}, width_in=7.0, height_in=4.5)


@pytest.mark.parametrize("polar", [False, True])
def test_a_short_list_keeps_the_columns_of_the_screen(
    drawn: list[dict[str, Any]], polar: bool
) -> None:
    _draw(polar, {**HAND, "columns": 6}, SHORT)
    assert drawn[-1]["columns"] == 6


@pytest.mark.parametrize("columns", [None, 0, -2, 2.5, "3", True])
def test_an_unusable_column_count_is_left_alone(
    drawn: list[dict[str, Any]], columns: Any
) -> None:
    _draw(False, {**HAND, "columns": columns}, LONG)
    assert drawn[-1]["columns"] == 1


def test_the_columns_of_a_legend_nobody_placed_are_left_alone(
    drawn: list[dict[str, Any]],
) -> None:
    _draw(False, {"show": True, "loc": "upper left", "columns": 6}, SHORT)
    assert drawn[-1]["columns"] == 1


def test_names_wrapped_on_screen_make_the_text_small_enough_for_the_width(
    drawn: list[dict[str, Any]],
) -> None:
    _draw(False, {**HAND}, LONG)
    plain = drawn[-1]
    _draw(False, {**HAND, "width": plain["width"] * 0.75}, LONG)
    narrow = drawn[-1]
    assert narrow["size"] < plain["size"]
    assert narrow["width"] <= plain["width"] * 0.75 + 0.01


def test_a_width_no_text_size_reaches_leaves_the_text_as_it_is(
    drawn: list[dict[str, Any]],
) -> None:
    _draw(False, {**HAND}, LONG)
    plain = drawn[-1]
    _draw(False, {**HAND, "width": 0.05}, LONG)
    assert drawn[-1]["size"] == plain["size"]


def test_the_polar_request_takes_the_layout() -> None:
    spec = PolarLegendSpec(loc="axes", columns=3, width=0.4)
    assert (spec.model_dump()["columns"], spec.model_dump()["width"]) == (3, 0.4)


@pytest.mark.parametrize("leg", [{"loc": "upper right"}, {"loc": "axes", "anchor": [0.3, 0.05]}])
def test_an_exported_panel_keeps_a_column_legend_inside_its_frame(
    drawn: list[dict[str, Any]], leg: dict[str, Any]
) -> None:
    """The screen drops columns of a panel legend wider than its frame; so does the export."""
    names = ["Nuclear profile", "Magnetization parallel", "Magnetization perpendicular"]
    ov = {
        "legend": {"show": True, **leg},
        "text_fonts": {"legend": {"columns": 2, "by_row": True}},
    }
    series = [(n, np.sin(X + i) + 2) for i, n in enumerate(names)]
    panels = [PagePanel(x=X, series=series, row=0, col=k, overrides=ov) for k in range(2)]
    render_figure_page(panels, rows=1, cols=2, fmt="png", width_in=6.0, height_in=3.0)
    for legend in drawn[-2:]:
        assert legend["left"] >= -0.001 and legend["right"] <= 1.001


def test_a_list_too_long_above_a_twin_axis_plot_stays_on_the_page(
    drawn: list[dict[str, Any]],
) -> None:
    """25 long names, large text, a small page: the columns that keep every name on it."""
    base = ["Nuclear profile", "Magnetization parallel", "Magnetization perpendicular",
            "Total SLD", "A rather long sample name 5 at 300 K",
            "A rather long sample name 6 at 300 K"]
    body = {
        "dataset": {
            "time": np.linspace(1.0, 30.5, 60).tolist(),
            "values": [[(k + 1) * (10.0 + 80.0 * i / 59) for k in range(25)] for i in range(60)],
            "labels": [base[k % 6] for k in range(25)],
            "units": [""] * 25,
            "metadata": {},
        },
        "y_keys": list(range(25)), "y2_keys": [24], "y2_label": "Second axis (kA/m)",
        "width_in": 3.5, "height_in": 2.6, "fmt": "png",
        "x_label": "Depth (nm)", "y_label": "Density (arb. units)",
        "overrides": {
            "legend": {"show": True, "loc": "outside top", "anchor": [1, -1]},
            "label_size": 16, "tick_size": 14, "legend_size": 14, "title_size": 18,
        },
    }
    token = "t" * 40
    client = TestClient(create_app(api_token=token), base_url="http://127.0.0.1")
    res = client.post("/api/export/figure", json=body, headers={"x-quantized-token": token})
    assert res.status_code == 200
    assert drawn[-1]["whole"] == 25
