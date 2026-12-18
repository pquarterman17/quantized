"""A statistics export at a journal column's width shrinks its glyphs (usability pass 41, U1)."""

from __future__ import annotations

import numpy as np
import pytest
from matplotlib.figure import Figure

from quantized.calc.figure_stat_small import MIN_LINE_PT, REF_WIDTH_IN, shrink_for_small_figure
from quantized.calc.figure_statplots import render_statplot_figure


def _axes() -> tuple[Figure, object]:
    fig = Figure()
    ax = fig.subplots()
    ax.plot([0, 1], [0, 1], linewidth=2.0, marker="o", markersize=6, markeredgewidth=1.0)
    ax.scatter([0.5], [0.5], s=40)
    return fig, ax


def test_a_small_figure_scales_lines_markers_and_scatter_area() -> None:
    _fig, ax = _axes()
    k = shrink_for_small_figure(ax, 3.0)
    assert k == pytest.approx(0.5)
    line = ax.get_lines()[0]
    assert line.get_linewidth() == pytest.approx(1.0)
    assert line.get_markersize() == pytest.approx(3.0)
    assert ax.collections[0].get_sizes()[0] == pytest.approx(10.0)  # area: k squared


def test_the_default_width_and_wider_are_untouched() -> None:
    _fig, ax = _axes()
    assert shrink_for_small_figure(ax, REF_WIDTH_IN) == 1.0
    assert shrink_for_small_figure(ax, 12.0) == 1.0
    assert ax.get_lines()[0].get_linewidth() == pytest.approx(2.0)


def test_a_line_never_goes_below_the_floor() -> None:
    _fig, ax = _axes()
    ax.get_lines()[0].set_linewidth(0.6)
    shrink_for_small_figure(ax, 1.0)
    assert ax.get_lines()[0].get_linewidth() == MIN_LINE_PT


def test_a_box_export_at_a_narrow_width_renders() -> None:
    rng = np.random.default_rng(1)
    data = [rng.normal(size=30), rng.normal(1, 1, size=30)]
    narrow = render_statplot_figure("box", data, fmt="png", labels=["a", "b"], width_in=3.5)
    wide = render_statplot_figure("box", data, fmt="png", labels=["a", "b"])
    assert narrow[:8] == wide[:8] == b"\x89PNG\r\n\x1a\n"
