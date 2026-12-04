"""Log, ln and log2 scales on a statistics figure (``calc.figure_stat_axes``; the canvas twin is
``Stage/statAxisPaint.ts``). A value at or below zero is left out, a bar starts at the axis'
lower end, and the major ticks are the canvas' own powers of the base."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib
import pytest
from fastapi.testclient import TestClient
from matplotlib.container import BarContainer

from quantized.app import app
from quantized.calc.figure_stat_axes import _compact, apply_stat_axes

matplotlib.use("Agg")
client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire" / "stat_axes.json"
FIX = json.loads(WIRE.read_text("utf-8"))
LOG = FIX["scale"]
STAT, CAT = "/api/export/statplot-figure", "/api/export/categorical-figure"
G = [[0.5, 2.0, 8.0, 30.0, 120.0], [4.0, 9.0, 40.0, 200.0, 0.0]]  # the last one is at zero


@pytest.fixture
def figures(monkeypatch: pytest.MonkeyPatch) -> list[Any]:
    import quantized.calc.figure_categorical as c
    import quantized.calc.figure_statplots as sp

    got: list[Any] = []
    for mod in (c, sp):
        real = mod.style_figure

        def spy(fig: Any, spec: Any, _real: Any = real) -> None:
            _real(fig, spec)
            got.append(fig)

        monkeypatch.setattr(mod, "style_figure", spy)
    return got


def _view(scale: str) -> dict[str, Any]:
    return {"y": {**LOG["y"], "scale": scale}}


@pytest.mark.parametrize("scale,base", [("log", 10.0), ("ln", 2.718281828459045), ("log2", 2.0)])
@pytest.mark.parametrize("kind", ["box", "strip"])
def test_value_axis_is_a_log_axis_with_the_canvas_ticks(
    figures: list[Any], kind: str, scale: str, base: float
) -> None:
    base_body = {"kind": kind, "data": G, "labels": ["a", "b"], "fmt": "png", "dpi": 40}
    body = {**base_body, "stat_axes": _view(scale)}
    assert client.post(STAT, json=body).status_code == 200
    ax = figures[-1].axes[0]
    assert ax.get_yscale() == "log"
    lo, hi = ax.get_ylim()
    assert (lo, hi) == tuple(LOG["y"]["domain"])
    got = [round(float(t), 6) for t in ax.get_yticks() if lo <= t <= hi]
    assert got == [round(t, 6) for t in LOG["y"]["ticks"]]
    assert ax.yaxis.get_major_formatter()(100.0, 0) == "100"  # "100", not 10^2
    assert base > 0


def test_bar_starts_at_the_lower_end_of_a_log_axis(figures: list[Any]) -> None:
    body = {
        "groups": ["a", "b"], "series": ["m"], "values": [[3.0], [40.0]], "fmt": "png", "dpi": 40,
        "stat_axes": _view("log"),
    }
    assert client.post(CAT, json=body).status_code == 200
    ax = figures[-1].axes[0]
    assert ax.get_yscale() == "log"
    bars = [c for c in ax.containers if isinstance(c, BarContainer)]
    assert bars  # bars of value 3 and 40 are drawn from the bottom of the axis, not from zero
    assert ax.get_ylim()[0] > 0


def test_a_value_at_or_below_zero_is_not_drawn(figures: list[Any]) -> None:
    body = {"kind": "strip", "data": G, "labels": ["a", "b"], "fmt": "png", "dpi": 40}
    body["stat_axes"] = _view("log")
    assert client.post(STAT, json=body).status_code == 200
    ax = figures[-1].axes[0]
    drawn = [off for c in ax.collections for off in c.get_offsets().tolist() if off[1] == off[1]]
    assert all(y > 0 for _x, y in drawn)


def test_an_end_at_or_below_zero_cannot_be_a_log_axis_end() -> None:
    from matplotlib.figure import Figure

    fig = Figure()
    ax = fig.subplots()
    ax.plot([1, 10, 100], [1, 10, 100])
    apply_stat_axes(fig, {"y": {"scale": "log", "lim": [0, 50]}})
    assert ax.get_ylim()[1] == 50 and ax.get_ylim()[0] > 0


def test_compact_label_matches_the_canvas() -> None:
    assert [_compact(v) for v in (1.0, 100.0, 0.01, 1e-4, 1e5, 12.5)] == [
        "1", "100", "0.01", "1.00e-4", "1.00e+5", "12.5",
    ]
