"""An "outside right" legend of a figure with a second Y axis clears that axis (the export).

The legend used to hang 2 % of the axes' width past the right frame edge, which is where the Y2
tick numbers and title are drawn: it sat against the numbers (2026-12-06). It now starts beyond
the right axis' own extent by a gap; a legend placed anywhere else, or on a figure with no second
axis, is not moved.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg
from matplotlib.collections import QuadMesh

from quantized.app import app
from quantized.calc.figure_twin_legend_gap import GAP_PT

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "colour_points.json").read_text(encoding="utf-8")
)["cases"]
Y2_CASE = next(c for c in CASES if c["request"].get("y2_keys"))
ONE_AXIS_CASE = next(c for c in CASES if not c["request"].get("y2_keys"))


def _figure(monkeypatch: pytest.MonkeyPatch, request: dict[str, Any], loc: str) -> Any:
    body = json.loads(json.dumps(request))
    body["overrides"]["legend"] = {"show": True, "loc": loc}
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    fig = kept[-1]
    FigureCanvasAgg(fig)
    fig.canvas.draw()
    return fig


def _data_axes(fig: Any) -> list[Any]:
    return [a for a in fig.axes if not any(isinstance(c, QuadMesh) for c in a.collections)]


def _legend_left(fig: Any) -> float:
    legend = next(lg for a in _data_axes(fig) if (lg := a.get_legend()) is not None)
    return float(legend.get_window_extent(fig.canvas.get_renderer()).x0)


def _right_reach(fig: Any) -> float:
    renderer = fig.canvas.get_renderer()
    return max(float(a.get_tightbbox(renderer).x1) for a in _data_axes(fig)[1:])


def test_the_legend_starts_beyond_the_right_axis_numbers_and_title(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _figure(monkeypatch, Y2_CASE["request"], "outside right")
    gap_px = GAP_PT / 72.0 * fig.dpi
    assert _legend_left(fig) >= _right_reach(fig) + gap_px - 1.0


def test_a_legend_placed_inside_is_not_moved(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figure(monkeypatch, Y2_CASE["request"], "upper left")
    primary = _data_axes(fig)[0]
    assert _legend_left(fig) < float(primary.bbox.x1)


def test_a_figure_with_one_axis_keeps_the_legends_own_anchor(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _figure(monkeypatch, ONE_AXIS_CASE["request"], "outside right")
    (ax,) = _data_axes(fig)
    legend = ax.get_legend()
    if legend is None:
        pytest.skip("the case draws no legend")
    anchor = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
    assert anchor.x0 == pytest.approx(1.02)
