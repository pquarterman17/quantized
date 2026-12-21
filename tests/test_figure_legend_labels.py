"""An automatic legend in the export keeps off the labels on the plot: a reference line's label,
an annotation (``calc.figure_legend_labels``; the screen's half is ``refLabelFlatDraw.test.ts``,
which pins the boxes the canvas legend keeps off). Measured on the drawn figure."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Any

import numpy as np
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.figure import Figure

from quantized.calc.figure import render_figure
from quantized.calc.figure_legend_memo import memoize_best_legends

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import text_overlap as to  # noqa: E402


def _covered(fig: Any) -> list[str]:
    """The labels the legend of the first axes lies on, as the export draws it."""
    with memoize_best_legends():
        fig.canvas.draw()
        rend = fig.canvas.get_renderer()
        ax = fig.axes[0]
        legend = ax.get_legend().get_window_extent(rend)
        return [t.get_text() for t in ax.texts if t.get_window_extent(rend).overlaps(legend)]


def test_best_place_is_not_over_a_label() -> None:
    """Data everywhere but the top left, where a label stands: matplotlib counted the label as one
    point and put the legend on it; a place over data is taken instead."""
    fig = Figure(figsize=(6, 4), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    rng = np.random.default_rng(0)
    pts = rng.uniform(0, 10, size=(3000, 2))
    pts = pts[~((pts[:, 0] < 4) & (pts[:, 1] > 6))]  # the top left is free of data
    ax.plot(pts[:, 0], pts[:, 1], ".", label="data")
    ax.plot([0, 10], [5, 5], label="fit")
    ax.annotate("Ms saturation", xy=(0.2, 9.0), xycoords="data")
    ax.set(xlim=(0, 10), ylim=(0, 10))
    ax.legend(loc="best")
    assert _covered(fig) == []


def test_a_label_on_a_second_axis_counts_too() -> None:
    fig = Figure(figsize=(6, 4), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    rng = np.random.default_rng(1)
    pts = rng.uniform(0, 10, size=(3000, 2))
    pts = pts[~((pts[:, 0] < 4) & (pts[:, 1] > 6))]
    ax.plot(pts[:, 0], pts[:, 1], ".", label="data")
    ax.plot([0, 10], [5, 5], label="fit")
    ax.set(xlim=(0, 10), ylim=(0, 10))
    twin = ax.twinx()
    twin.set_ylim(0, 10)
    note = twin.annotate("Tc", xy=(0.2, 8.5), xycoords="data", fontsize=24)
    ax.legend(loc="best")
    with memoize_best_legends():
        fig.canvas.draw()
        rend = fig.canvas.get_renderer()
        assert not note.get_window_extent(rend).overlaps(ax.get_legend().get_window_extent(rend))


def _crowded_case() -> tuple[list[float], list[tuple[str, list[float]]], list[dict[str, Any]]]:
    """Four noisy curves over the whole plot and one horizontal reference line: the case a random
    sweep of exported figures found the legend on the line's label in (seed 2, figure 53)."""
    rng = np.random.default_rng(2)
    x = np.linspace(0, 100, 200)
    for trial in range(54):
        series = []
        for k in range(rng.integers(2, 5)):
            a, b, c = rng.uniform(0, 8), rng.uniform(-0.06, 0.06), rng.uniform(0, 3)
            ys = [
                float(np.clip(a + b * v + c * np.sin(v / rng.uniform(3, 20)), 0.2, 7.8)) for v in x
            ]
            series.append((f"S{k}", ys))
        lines = []
        for j in range(rng.integers(1, 4)):
            axis = str(rng.choice(["x", "y"]))
            v = float(rng.uniform(5, 95) if axis == "x" else rng.uniform(0.5, 7.5))
            lines.append({"axis": axis, "value": v, "label": f"line {j} label"})
        if trial == 53:
            return [float(t) for t in x], series, lines
    raise AssertionError("unreachable")


def test_exported_legend_with_no_free_place_keeps_off_the_label() -> None:
    x, series, lines = _crowded_case()
    assert [ln["axis"] for ln in lines] == ["y"]  # the case is still the one found
    ov = {
        "ref_lines": lines, "x_lim": [0, 100], "y_lim": [0, 8],
        "margins": {"left": 0.1, "right": 0.05, "top": 0.05, "bottom": 0.1},  # no room below
    }
    with to.capture() as caps:
        assert render_figure(x, series, fmt="png", dpi=100, overrides=ov)
    assert _covered(caps[-1][0]) == []
