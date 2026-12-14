"""The export's x10^n factor follows its tick numbers: an axis whose tick labels are hidden
(``lines.labels.show: false``) draws no factor either -- alone it reads as a stray mark over a
bare axis. matplotlib hides the offset text with the labels; this pins that for the export.
The screen half is ``frontend/src/lib/autoTickMultiplier.test.ts`` (usability pass 1)."""

from __future__ import annotations

from typing import Any

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import pytest  # noqa: E402
from matplotlib.ticker import FixedLocator  # noqa: E402

from quantized.calc.axis_lines import apply_axis_lines  # noqa: E402
from quantized.calc.figure_ticks import apply_tick_formats  # noqa: E402

TICKS = [0.0, 0.001, 0.002, 0.003]


def _factor_drawn(labels: dict[str, Any] | None, axis: str) -> tuple[str, bool]:
    fig, ax = plt.subplots()
    ax.plot(TICKS, TICKS)
    target = ax.yaxis if axis == "y" else ax.xaxis
    target.set_major_locator(FixedLocator(TICKS))
    fmt = {"lines": {"labels": labels}} if labels is not None else None
    apply_tick_formats(ax, fmt if axis == "x" else None, fmt if axis == "y" else None)
    if fmt:
        apply_axis_lines(ax, axis, fmt, side="bottom" if axis == "x" else "left", scale="linear")
    fig.canvas.draw()
    text = target.get_offset_text()
    out = (text.get_text(), text.get_visible())
    plt.close(fig)
    return out


@pytest.mark.parametrize("axis", ["x", "y"])
def test_factor_is_drawn_with_its_numbers(axis: str) -> None:
    assert _factor_drawn({"show": True}, axis) == ("×10⁻³", True)
    assert _factor_drawn(None, axis) == ("×10⁻³", True)


@pytest.mark.parametrize("axis", ["x", "y"])
def test_factor_is_not_drawn_over_hidden_numbers(axis: str) -> None:
    assert _factor_drawn({"show": False}, axis)[1] is False


def test_whole_export_draws_no_factor_over_a_bare_axis() -> None:
    from quantized.calc.figure import render_figure

    x = [0.0, 1.0, 2.0, 3.0]
    y = [0.0, 0.001, 0.002, 0.003]
    shown = render_figure(x, [("m", y)], fmt="svg", y_fmt={"mode": "auto"}).decode()
    bare = render_figure(
        x, [("m", y)], fmt="svg", y_fmt={"mode": "auto", "lines": {"labels": {"show": False}}}
    ).decode()
    assert "10⁻³" in shown
    assert shown != bare
    assert "−3" not in bare and "⁻³" not in bare
