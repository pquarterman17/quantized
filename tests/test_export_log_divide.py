"""A log axis with "Divide by" keeps its tick numbers in the export (they were written blank)."""

from __future__ import annotations

from typing import Any

from matplotlib.figure import Figure

from quantized.calc.axis_extras import apply_axis_extras
from quantized.calc.figure_scale import apply_axis_scale


def test_divided_sub_decade_log_axis_writes_the_divided_numbers() -> None:
    fig = Figure()
    ax: Any = fig.add_subplot()
    ax.plot([0.0092, 0.035], [0.0, 1.0])
    apply_axis_scale(ax, "x", "log")
    ax.set_xlim(0.0092, 0.035)
    apply_axis_extras(ax, {"mode": "auto", "divide": 0.1}, None)
    fig.canvas.draw()
    shown = [t.get_text() for t in ax.get_xticklabels() if t.get_text()]
    assert shown[0] == "0.1"
    assert len(shown) > 1
