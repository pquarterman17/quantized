"""An imported open symbol in the EXPORT (F-1800): a white body under its edge, Origin's small
centre dot, and an edge thickness of Origin's own that follows the page scale inside the size.
"""

from __future__ import annotations

from typing import Any

import matplotlib.colors
import numpy as np
import pytest
from matplotlib.lines import Line2D

from quantized.calc.figure_page_scale import scale_styles
from quantized.calc.figure_symbol_look import valid_interior
from quantized.calc.figure_symbols import apply_symbol_details
from test_export_symbol_look import BASE, _figure, _layers


def _hex(c: Any) -> str:
    return matplotlib.colors.to_hex(c, keep_alpha=False)


def test_a_white_body_is_drawn_white_under_its_edge() -> None:
    line = Line2D([0], [0], marker="o", markersize=9, color="#cc0000")
    apply_symbol_details(line, {"marker": True, "marker_face": "#ffffff"})
    assert _hex(line.get_markerfacecolor()) == "#ffffff"
    assert _hex(line.get_markeredgecolor()) == "#cc0000"


def test_the_small_dot_is_eight_percent_of_the_size(monkeypatch: pytest.MonkeyPatch) -> None:
    assert valid_interior("smalldot")
    style = {**BASE, "marker_interior": "smalldot", "marker_edge": "#000000"}
    body, dot, outline = _layers(_figure(monkeypatch, style))
    width = np.ptp(dot.get_marker().vertices[:-1, 0])  # the last vertex is the anchor at the reach
    assert width == pytest.approx(0.08, abs=1e-6)  # of a symbol one unit wide
    assert _hex(dot.get_markerfacecolor()) == "#000000"
    big = _layers(_figure(monkeypatch, {**style, "marker_interior": "dot"}))[1]
    assert np.ptp(big.get_marker().vertices[:-1, 0]) == pytest.approx(0.3, abs=1e-6)
    assert _hex(outline.get_markeredgecolor()) == "#000000" and body is not None


def _drawn(spec: dict[str, Any], f: float) -> tuple[float, float]:
    scaled = (scale_styles([spec], f) or [None])[0]
    assert scaled is not None
    line = Line2D([0], [0], marker="s", markersize=float(scaled["marker_size"]))
    apply_symbol_details(line, scaled)
    edge = float(line.get_markeredgewidth())
    return float(line.get_markersize()) + edge, edge


def test_an_edge_of_origins_own_scales_with_the_page_inside_the_size() -> None:
    spec = {"marker": True, "marker_size": 10, "marker_edge_width": 2}
    both = {**spec, "origin_sized": ["marker_size", "marker_edge_width"]}
    assert _drawn(both, 0.5) == pytest.approx((5.0, 1.0))
    assert _drawn(both, 2.0) == pytest.approx((20.0, 4.0))
    # an edge the user typed is drawn as typed on a symbol whose size is still Origin's
    assert _drawn({**spec, "origin_sized": ["marker_size"]}, 0.5) == pytest.approx((5.0, 2.0))
