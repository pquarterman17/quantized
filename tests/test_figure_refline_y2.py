"""A reference line of the second Y axis in the export (plan item 56, P77): on the twin axes at its value
there, never on the primary; a plot with no second axis draws none (as the screen)."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt
import numpy as np
import pytest

from quantized.calc.figure import draw_series_axes
from quantized.calc.figure_overrides import _validate_overrides
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_y2 import render_with_secondary_axis


def _two_axes(ov: dict):
    fig, ax = plt.subplots()
    x = np.linspace(0, 10, 10)
    render_with_secondary_axis(
        fig,
        ax,
        x,
        [("a", x), ("b", x * 100)],
        None,
        [False, True],
        st=figure_style("default"),
        ov=ov,
        x_log=False,
        y_log=False,
        x_scale=None,
        y_scale=None,
        title="",
        x_label="",
        y_label="",
        x_fmt=None,
        y_fmt=None,
        x_step=None,
        y_step=None,
        y2_label="",
        y2_scale=None,
        y2_fmt=None,
        y2_step=None,
    )
    return fig, ax, fig.axes[1]


def _hlines(ax):
    return [ln for ln in ax.lines if len(ln.get_xdata()) == 2]


def test_a_y2_line_is_on_the_twin_at_its_value_and_not_on_the_primary() -> None:
    fig, ax, ax2 = _two_axes(
        {
            "ref_lines": [
                {"axis": "y", "value": 3.0},
                {"axis": "y2", "value": 500.0, "color": "#ff0000"},
            ]
        }
    )
    assert [ln.get_ydata()[0] for ln in _hlines(ax)] == [3.0]
    (line,) = _hlines(ax2)
    assert (
        line.get_ydata()[0] == 500.0 and line.get_gid() == "refline:1"
    )  # the sequence index, as the hit map reads it
    plt.close(fig)


def test_a_plot_without_a_second_axis_draws_no_y2_line() -> None:
    fig, ax = plt.subplots()
    x = np.linspace(0, 10, 5)
    draw_series_axes(
        fig,
        ax,
        x,
        [("y", x)],
        st=figure_style("default"),
        ov={"ref_lines": [{"axis": "y2", "value": 2.0}]},
    )
    assert not _hlines(ax)
    plt.close(fig)


def test_the_axis_is_validated() -> None:
    _validate_overrides({"ref_lines": [{"axis": "y2", "value": 1.0}]})
    with pytest.raises(ValueError, match="ref_lines axis"):
        _validate_overrides({"ref_lines": [{"axis": "y3", "value": 1.0}]})
