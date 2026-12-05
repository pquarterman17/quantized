"""A vector figure of over 20,000 markers rasterizes them and says so; a small one
and a raster format are untouched (plan: huge-markers)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.figure import render_figure
from quantized.calc.figure_heavy_markers import HEAVY_MARKERS
from quantized.calc.figure_warnings import collect_figure_warnings

_MARKED = [
    {"color": "#1a6fdf", "width": 0.5, "line": "solid", "marker": True, "marker_size": 6,
     "marker_shape": "square"}
]


def _render(n: int, fmt: str) -> tuple[bytes, list[str]]:
    x = np.linspace(0, 1, n)
    y = np.sin(x * 40)
    with collect_figure_warnings() as notes:
        data = render_figure(x, [("a", y)], fmt=fmt, series_styles=_MARKED, dpi=100)
    return data, list(notes)


def test_a_small_vector_figure_keeps_vector_markers() -> None:
    data, notes = _render(500, "svg")
    assert b"<image" not in data
    assert not [n for n in notes if "markers" in n]


@pytest.mark.parametrize("fmt", ["svg", "pdf"])
def test_a_heavy_vector_figure_rasterizes_its_markers_and_says_so(fmt: str) -> None:
    data, notes = _render(HEAVY_MARKERS + 500, fmt)
    assert any("point markers" in n and fmt.upper() in n for n in notes)
    if fmt == "svg":
        assert b"<image" in data
        assert len(data) < 2_000_000  # 20,500 vector markers are several MB
    assert data


def test_a_heavy_png_is_left_alone() -> None:
    _, notes = _render(HEAVY_MARKERS + 500, "png")
    assert not [n for n in notes if "point markers" in n]
