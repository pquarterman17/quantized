"""A stick-only series (no line, no marker, drop lines) keeps a legend swatch on export."""

from __future__ import annotations

import matplotlib

matplotlib.use("Agg")

import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
import pytest  # noqa: E402

from quantized.calc.figure import draw_series_axes  # noqa: E402
from quantized.calc.figure_styles import figure_style  # noqa: E402

X = np.arange(6.0)
Y = [float(v) for v in X + 1]


def _legend_handles(specs: list[dict[str, object]], ov: dict | None = None):
    fig, ax = plt.subplots()
    series = [(f"S{i}", Y) for i in range(len(specs))]
    draw_series_axes(fig, ax, X, series, st=figure_style("aps"), ov=ov or {"legend": {}}, series_styles=specs)
    fig.canvas.draw()
    leg = ax.get_legend()
    assert leg is not None
    return leg.legend_handles


def test_stick_only_series_lists_a_stick() -> None:
    stick = {"width": 0, "drop_lines": "x", "color": "#d62728"}
    h = _legend_handles([stick, {"color": "#1f77b4"}])
    assert h[0].get_marker() == "|" and h[0].get_markeredgecolor() == "#d62728"
    assert h[0].get_markeredgewidth() > 0
    assert h[1].get_marker() in ("", "None", None) and h[1].get_linewidth() > 0  # a plain line is untouched


def test_stick_swatch_takes_the_drop_look() -> None:
    spec = {"width": 0, "drop_lines": "both", "drop_color": "#00ff00", "drop_width": 2.0}
    (h, _) = _legend_handles([spec, {"color": "#1f77b4"}])
    assert h.get_marker() == "+" and h.get_markeredgewidth() == 2.0 and h.get_markeredgecolor() == "#00ff00"


@pytest.mark.parametrize("extra", [{"marker": True}, {"width": 1.5}])
def test_a_series_with_another_mark_keeps_its_own_swatch(extra: dict[str, object]) -> None:
    spec = {"width": 0, "drop_lines": "x", **extra}
    h = _legend_handles([spec, {}])
    assert h[0].get_marker() != "|"
