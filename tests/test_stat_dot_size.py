"""The export draws the screen's outlier and point dot, relative to the plot (wire fixture)."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import numpy as np
import pytest

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

from quantized.calc import figure_stat_dots as dots  # noqa: E402
from quantized.calc.figure_statplots import render_statplot_figure  # noqa: E402

WIRE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "stat_dot_size.json").read_text(encoding="utf-8")
)


def _ax(width_pt: float) -> Any:
    fig = plt.figure(figsize=(width_pt / 72.0 / 0.8, 3))
    return fig.add_axes((0.1, 0.1, 0.8, 0.8))


def test_the_constants_are_the_fixtures() -> None:
    assert dots.REFERENCE_PLOT_PX == WIRE["reference_plot_px"]
    assert dots.FLIER_FRACTION == pytest.approx(2 * WIRE["flier_radius_px"] / WIRE["reference_plot_px"])
    assert dots.POINT_FRACTION == pytest.approx(2 * WIRE["point_radius_px"] / WIRE["reference_plot_px"])
    assert (dots.MIN_PT, dots.MAX_PT) == (WIRE["min_pt"], WIRE["max_pt"])


@pytest.mark.parametrize("case", WIRE["cases"])
def test_diameters_match_the_fixture(case: dict[str, float]) -> None:
    ax = _ax(case["axes_width_pt"])
    assert dots.flier_props(ax)["markersize"] == pytest.approx(case["flier_pt"], rel=1e-6)
    assert np.sqrt(dots.point_area(ax)) == pytest.approx(case["point_pt"], rel=1e-6)
    plt.close(ax.figure)


def test_an_exported_box_draws_small_fliers() -> None:
    png = render_statplot_figure(
        "box", [[1, 2, 3, 2, 2, 3, 40], [1, 2, 3, 2, 2, 3, -30]], labels=["a", "b"], fmt="png"
    )
    assert png[:4] == b"\x89PNG"
    # the flier marker is no longer matplotlib's 6 pt
    ax = _ax(360)
    parts = ax.boxplot([[1, 2, 3, 2, 2, 3, 40]], flierprops=dots.flier_props(ax))
    assert parts["fliers"][0].get_markersize() < 3
    plt.close(ax.figure)
