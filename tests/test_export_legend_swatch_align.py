"""Legend swatches in the export follow the canvas: one start, one length, a readable line.

The canvas draws every line swatch from one x to another with its width capped at 4 px, and a bar
swatch as a box. matplotlib's line handle projects past the box by half its width, so an 8 pt line
read as a bar and a bar beside lines looked short and offset (``calc.figure_legend_swatch``).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.lines import Line2D
from matplotlib.patches import Patch

from quantized.app import app
from quantized.calc.figure_legend_swatch import MAX_LINE_PT, swatch_kwargs

client = TestClient(app)
BASE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "legend_look.json").read_text(encoding="utf-8")
)["cases"][0]["request"]


def _legend(monkeypatch: pytest.MonkeyPatch, styles: list[dict[str, Any]], **extra: Any) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    n = len(styles)
    body = {
        **BASE,
        "y_keys": list(range(n)),
        "series_styles": styles,
        "fmt": "png",
        "dataset": {
            "time": [0, 1, 2, 3],
            "values": [[1, 5, 9, 3][:n], [2, 6, 8, 3][:n], [3, 5, 9, 3][:n], [4, 7, 8, 3][:n]],
            "labels": ["a", "b", "c", "d"][:n],
            "units": [""] * n,
            "metadata": {},
        },
        **extra,
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[0]
    fig.canvas.draw()
    if "y2_keys" in extra:
        assert len(fig.axes) == 2, "a real secondary axis"
    return fig.axes[0].get_legend()


def _span(handle: Any) -> tuple[float, float]:
    """Left and right edge of a swatch in display px (the stroke's own caps included)."""
    if isinstance(handle, Line2D):
        xs = np.asarray(handle.get_xdata(), dtype=float)
        px = handle.get_transform().transform(np.column_stack([xs, np.zeros_like(xs)]))[:, 0]
        cap = 0.0 if handle.get_solid_capstyle() == "butt" else handle.get_linewidth() / 2
        reach = cap * handle.figure.dpi / 72.0
        return float(px.min() - reach), float(px.max() + reach)
    box = handle.get_window_extent()
    return float(box.x0), float(box.x1)


def test_a_thick_line_is_capped_and_a_bar_has_the_same_extent(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    legend = _legend(
        monkeypatch,
        [
            {"color": "#1f77b4", "width": 8},
            {"color": "#d62728", "bars": True},
            {"color": "#2ca02c"},
        ],
    )
    thick, bar, thin = legend.legend_handles
    assert isinstance(thick, Line2D) and isinstance(bar, Patch) and isinstance(thin, Line2D)
    assert thick.get_linewidth() == MAX_LINE_PT
    assert thin.get_linewidth() == pytest.approx(1.2)  # a thin line keeps its own width
    spans = [_span(h) for h in (thick, bar, thin)]
    for lo, hi in spans:
        assert lo == pytest.approx(spans[1][0], abs=0.6)
        assert hi == pytest.approx(spans[1][1], abs=0.6)


def test_a_legend_of_thin_lines_is_left_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    legend = _legend(monkeypatch, [{"color": "#1f77b4"}, {"color": "#2ca02c", "width": 3}])
    assert all(h.get_solid_capstyle() == "projecting" for h in legend.legend_handles)
    assert [h.get_linewidth() for h in legend.legend_handles] == [1.2, 3.0]


def test_swatch_kwargs_asks_only_when_needed() -> None:
    thin = Line2D([0, 1], [0, 1], linewidth=1.5)
    thick = Line2D([0, 1], [0, 1], linewidth=8)
    markers = Line2D([0], [0], linestyle="None", marker="o", linewidth=8)
    box = Patch()
    assert swatch_kwargs([thin, thin]) == {}
    assert swatch_kwargs([markers]) == {}  # symbols alone have no stroke
    assert swatch_kwargs([box, box]) == {}  # boxes alone are already one length
    assert "handler_map" in swatch_kwargs([thick])
    assert "handler_map" in swatch_kwargs([thin, box])


def test_two_axes_and_grouped_legends_share_the_rule(monkeypatch: pytest.MonkeyPatch) -> None:
    legend = _legend(
        monkeypatch,
        [{"color": "#1f77b4", "width": 8}, {"color": "#d62728", "bars": True}],
        y2_keys=[1],
    )
    lines = [h for h in legend.legend_handles if isinstance(h, Line2D)]
    assert lines and all(h.get_linewidth() <= MAX_LINE_PT for h in lines)
