"""An Origin symbol is as wide as its size says WITH its edge (F-1539).

Origin's own pictures of one square at 3, 9 and 20 pt with an edge of 0 to 100 %: the outer width is
the size every time. A size the user typed keeps matplotlib's rule (the edge outside it).
"""

from __future__ import annotations

from typing import Any

import pytest
from matplotlib.lines import Line2D

from quantized.calc.figure_page_scale import scale_styles
from quantized.calc.figure_symbols import apply_symbol_details


def _drawn(spec: dict[str, Any], f: float = 1.0, marker: str = "s") -> tuple[float, float]:
    """``(outer width, edge width)`` of the marker drawn for ``spec`` on a page scaled by ``f``."""
    scaled = (scale_styles([spec], f) or [None])[0]
    assert scaled is not None
    size = float(scaled["marker_size"])
    line = Line2D([0], [0], marker=marker, markersize=size, markeredgewidth=1.8)
    apply_symbol_details(line, scaled)
    edge = float(line.get_markeredgewidth())
    return float(line.get_markersize()) + edge, edge


@pytest.mark.parametrize(("size", "edge"), [(3.0, 0.24), (9.0, 0.72), (20.0, 1.6)])
@pytest.mark.parametrize("fill", [None, "hollow"])
def test_the_automatic_edge_is_inside_the_size(size: float, edge: float, fill: str | None) -> None:
    spec = {"marker": True, "marker_size": size, "origin_sized": ["marker_size"]}
    outer, drawn = _drawn({**spec, **({"marker_fill": fill} if fill else {})}, f=0.5)
    assert outer == pytest.approx(size * 0.5)
    assert drawn == pytest.approx(edge * 0.5)


def test_an_edge_of_its_own_is_inside_the_size_too() -> None:
    spec = {"marker": True, "marker_size": 9, "origin_sized": ["marker_size"]}
    assert _drawn({**spec, "marker_edge_width": 2}) == pytest.approx((9, 2))
    assert _drawn({**spec, "marker_edge_width": 20})[0] == pytest.approx(9)  # never inside out


def test_a_typed_size_and_a_stroke_glyph_keep_their_rule() -> None:
    typed = {"marker": True, "marker_size": 9}
    assert _drawn(typed) == pytest.approx((10.8, 1.8))
    plus = {**typed, "origin_sized": ["marker_size"]}
    assert _drawn(plus, marker="+") == pytest.approx((10.8, 1.8))
