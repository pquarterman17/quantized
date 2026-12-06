"""Tick numbers keep their room in the export: thinned at a label gap, clear of whole symbols."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient
from matplotlib.backends.backend_agg import FigureCanvasAgg

from quantized.app import app
from quantized.calc.figure_tick_crowd import crowd_axis

matplotlib.rcParams["svg.hashsalt"] = "room"
client = TestClient(app)
BASE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "legend_look.json").read_text(encoding="utf-8")
)["cases"][0]["request"]


def _figure(height_in: float) -> Any:
    fig = matplotlib.figure.Figure(figsize=(3, height_in), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_axes((0.25, 0.2, 0.5, 0.6))
    ax.set_ylim(0, 10)
    ax.set_yticks([0, 2, 4, 6, 8, 10])
    ax.tick_params(labelsize=10)
    fig.canvas.draw()
    return fig, ax


def _clearance(ax: Any, fig: Any) -> float:
    rend = fig.canvas.get_renderer()
    boxes = sorted((t.get_window_extent(rend) for t in ax.get_yticklabels()), key=lambda b: b.y0)
    return min(b2.y0 - b1.y1 for b1, b2 in zip(boxes, boxes[1:], strict=False))


def test_numbers_that_nearly_touch_are_thinned() -> None:
    # find a plot height where the numbers neither overlap nor keep a third of an em apart
    for height in np.arange(1.2, 3.0, 0.02):
        fig, ax = _figure(float(height))
        gap = 0.35 * 10 * fig.dpi / 72.0
        if 1.0 < _clearance(ax, fig) < gap - 0.5:
            break
    else:  # pragma: no cover
        pytest.fail("no height with a near miss")
    rend = fig.canvas.get_renderer()
    assert crowd_axis(fig, ax, ax.yaxis, False, rend) > 0
    shown = [t for t in ax.get_yticklabels() if t.get_visible()]
    assert 2 <= len(shown) < 6


def test_numbers_with_room_are_untouched() -> None:
    fig, ax = _figure(4.0)
    assert crowd_axis(fig, ax, ax.yaxis, False, fig.canvas.get_renderer()) == 0
    assert all(t.get_visible() for t in ax.get_yticklabels())


def _export(monkeypatch: pytest.MonkeyPatch, style: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        **BASE,
        "y_keys": [0],
        "series_styles": [style],
        "fmt": "png",
        "dataset": {
            "time": [1, 4, 7],
            "values": [[2.3], [6.0], [9.0]],
            "labels": ["a"],
            "units": [""],
            "metadata": {},
        },
        "overrides": {**BASE["overrides"], "x_lim": [1, 7], "y_lim": [2, 12]},
    }
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[0].axes[0]


def test_a_text_symbol_on_the_frame_keeps_the_numbers_readable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _export(monkeypatch, {"width": 0, "marker_text": "AB", "marker_text_size": 28})
    proxies = [ln for ln in ax._qz_edge_lines if getattr(ln, "_qz_number_only", False)]
    assert proxies, "the text symbols are registered for the tick-number rule"
    moved = ax.yaxis.get_tick_params(which="major")["pad"] > ax.yaxis._qz_pad0
    assert moved or ax.__dict__.get("_qz_halo_axes"), "numbers moved out or outlined"


def test_a_plain_series_registers_no_number_proxy(monkeypatch: pytest.MonkeyPatch) -> None:
    ax = _export(monkeypatch, {"width": 0})
    assert not any(
        getattr(ln, "_qz_number_only", False) for ln in getattr(ax, "_qz_edge_lines", [])
    )


def test_the_size_key_keeps_its_numbers_clear_of_a_big_disc() -> None:
    from quantized.calc.figure_sizes import add_size_legend

    fig = matplotlib.figure.Figure(figsize=(4, 3), dpi=100)
    FigureCanvasAgg(fig)
    ax = fig.add_subplot()
    add_size_legend(ax, {"size_by": [0, 3, 6], "size_range": [6, 32]}, "#7c4dcc")
    fig.canvas.draw()
    legend = next(a for a in ax.artists if hasattr(a, "legend_handles"))
    rend = fig.canvas.get_renderer()
    texts = [t.get_window_extent(rend) for t in legend.get_texts()]
    for handle, text in zip(legend.legend_handles, texts, strict=True):
        box = handle.get_window_extent(rend)
        centre = (box.x0 + box.x1) / 2
        radius = handle.get_markersize() * fig.dpi / 72.0 / 2
        assert text.x0 >= centre + radius
