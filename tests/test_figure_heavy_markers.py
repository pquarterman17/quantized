"""A vector figure of over 20,000 markers stays vector unless the request asks for the
markers to be rasterized (owner rule: vector by default, new behaviour is an option)."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure import render_figure
from quantized.calc.figure_dense_choice import dense_markers_rasterized
from quantized.calc.figure_heavy_markers import HEAVY_MARKERS
from quantized.calc.figure_warnings import collect_figure_warnings

_MARKED = [
    {
        "color": "#1a6fdf",
        "width": 0.5,
        "line": "solid",
        "marker": True,
        "marker_size": 6,
        "marker_shape": "square",
    }
]


def _render(n: int, fmt: str, choice: bool) -> tuple[bytes, list[str]]:
    x = np.linspace(0, 1, n)
    y = np.sin(x * 40)
    with collect_figure_warnings() as notes, dense_markers_rasterized(choice):
        data = render_figure(x, [("a", y)], fmt=fmt, series_styles=_MARKED, dpi=100)
    return data, list(notes)


@pytest.mark.parametrize("choice", [False, True])
def test_a_small_figure_is_vector_either_way(choice: bool) -> None:
    data, notes = _render(500, "svg", choice)
    assert b"<image" not in data
    assert not [n for n in notes if "markers" in n]


def test_a_heavy_figure_stays_vector_by_default_and_warns() -> None:
    data, notes = _render(HEAVY_MARKERS + 500, "svg", False)
    assert b"<image" not in data
    assert data.count(b"<use") >= HEAVY_MARKERS  # one marker element each
    assert any("Rasterize dense markers" in n and "large" in n for n in notes)


@pytest.mark.parametrize("fmt", ["svg", "pdf"])
def test_a_heavy_figure_rasterizes_when_asked(fmt: str) -> None:
    data, notes = _render(HEAVY_MARKERS + 500, fmt, True)
    assert any("point markers" in n and fmt.upper() in n and "one picture" in n for n in notes)
    if fmt == "svg":
        assert b"<image" in data
        assert data.count(b"<use") < 100
        assert len(data) < 2_000_000


def test_a_heavy_png_is_left_alone() -> None:
    _, notes = _render(HEAVY_MARKERS + 500, "png", True)
    assert not [n for n in notes if "markers" in n]


def test_the_route_carries_the_choice() -> None:
    n = HEAVY_MARKERS + 500
    ds = {
        "time": np.linspace(0, 1, n).tolist(),
        "values": [[v] for v in np.sin(np.arange(n)).tolist()],
        "labels": ["a"],
        "units": [""],
        "metadata": {},
    }
    spec = {"dataset": ds, "y_keys": [0], "fmt": "svg", "series_styles": _MARKED, "dpi": 60}
    client = TestClient(app)
    plain = client.post("/api/export/figure", json=spec)
    small = client.post("/api/export/figure", json={**spec, "rasterize_dense_markers": True})
    assert plain.status_code == small.status_code == 200
    assert b"<image" not in plain.content and b"<image" in small.content
    assert len(small.content) * 10 < len(plain.content)
