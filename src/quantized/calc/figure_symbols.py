"""Symbol details for the publication renderer (origin gap audit 4 G10).

The export half of the canvas' ``markers.seriesPoints``: a series' marker
EDGE colour, FILL colour, fill opacity and "symbol every N points", from the
wire keys ``marker_edge`` / ``marker_face`` (hex) / ``marker_alpha`` (0..1) /
``marker_every`` (an int > 1). Applied to the drawn ``Line2D`` after it is
plotted, so every path that draws a marked line (the plain plot, Y2, x
breaks, facets) gets the same rule without each restating it.

Rules shared with the canvas:

* an edge or fill colour, or an opacity, fills the glyph with the fill colour
  (default: the line colour), the opacity applying to the fill only;
* an open symbol (``marker_fill: "hollow"``) keeps no fill;
* a size that is Origin's (``OUTER``, set by the page scale) is the symbol's width WITH its edge:
  Origin draws the edge inward, whatever its thickness (specimens of 3, 9 and 20 pt with edges
  of 0 to 100 %: the outer width is the size every time, F-1539), where matplotlib adds it
  outside. With no thickness of its own the edge is Origin's automatic one, 8 % of the size;
* the symbol skip counts the series' DRAWN points (finite x and y) in row
  order over all its rows and keeps every Nth, starting with the first. A
  spline's dense line keeps its knots' order (``markevery`` already lists
  them), so the skip runs over those.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np

from quantized.calc.figure_symbol_kinds import apply_symbol_kind
from quantized.calc.figure_symbol_look import apply_symbol_look
from quantized.calc.figure_text_symbols import apply_text_symbols
from quantized.heavy_import import heavy_imports

__all__ = ["OUTER", "apply_symbol_details"]

OUTER = "_marker_outer"  # style key: the marker size is the outer width (module docstring)
_CLOSEPOLY = 79  # matplotlib.path.Path.CLOSEPOLY
_AUTO_EDGE = 0.08  # Origin's automatic edge over the size (0.24 / 0.72 / 1.56 pt at 3 / 9 / 20)

# matplotlib codes of the glyphs the canvas draws open (`markers.FILLED_SHAPES`
# excludes plus, cross and star).
_OPEN = ("+", "x", "*")


def _alpha(v: Any) -> float | None:
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    f = float(v)
    return f if np.isfinite(f) and 0.0 <= f <= 1.0 else None


def _every(v: Any) -> int | None:
    if isinstance(v, bool) or not isinstance(v, int) or not 1 < v <= 100000:  # as the canvas
        return None
    return v


def _edge_width(v: Any) -> float | None:
    """The symbol edge width in points (``validEdgeWidth``): a number 0..20."""
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    f = float(v)
    return f if np.isfinite(f) and 0.0 <= f <= 20.0 else None


def _colour(v: Any) -> str | None:
    return v if isinstance(v, str) and v else None


def _skip_indices(line: Any, every: int) -> list[int]:
    """Every ``every``-th drawn point's index into the line's own data."""
    xs = np.asarray(line.get_xdata(), dtype=float)
    ys = np.asarray(line.get_ydata(), dtype=float)
    current = line.get_markevery()
    base = (
        [int(i) for i in current]
        if isinstance(current, (list, tuple, np.ndarray))
        else list(range(len(ys)))
    )
    drawn = [i for i in base if i < len(ys) and np.isfinite(xs[i]) and np.isfinite(ys[i])]
    return drawn[::every]


def _fit_edge_inside(line: Any, width: float | None) -> None:
    """Shrink the glyph so that it and its edge together are as wide as the size says. The open
    glyphs (plus, cross, asterisk) are strokes: their width is their own."""
    glyph = line.get_marker()
    codes = getattr(glyph, "codes", None)  # another shape is a path: a closed outline ends in 79
    if glyph in _OPEN if isinstance(glyph, str) else codes is None or _CLOSEPOLY not in codes:
        return
    size = float(line.get_markersize())
    edge = min(size * _AUTO_EDGE if width is None else width, size / 2.0)
    line.set_markeredgewidth(edge)
    line.set_markersize(size - edge)


def apply_symbol_details(line: Any, spec: Mapping[str, Any] | None) -> None:
    """Restyle the markers of an already-drawn ``Line2D`` from ``spec``. A line
    without markers, a bad value, or no detail key at all leaves it as it is
    (an export never fails on a style hint)."""
    if not isinstance(spec, Mapping) or not hasattr(line, "get_marker"):
        return
    # plan item 24: the text replaces the glyph
    if spec.get("marker_text") is not None or spec.get("marker_texts") is not None:
        apply_text_symbols(line, spec)
    if line.get_marker() in (None, "", " ", "None", "none"):
        return
    apply_symbol_kind(line, spec)  # item 55: one of Origin's other shapes
    edge = _colour(spec.get("marker_edge"))
    face = _colour(spec.get("marker_face"))
    alpha = _alpha(spec.get("marker_alpha"))
    every = _every(spec.get("marker_every"))
    width = _edge_width(spec.get("marker_edge_width"))
    if (
        width is not None
    ):  # item 55: Origin's Symbol > Edge Thickness, in points; unset keeps matplotlib's 1 pt
        line.set_markeredgewidth(width)
    if spec.get(OUTER):
        _fit_edge_inside(line, width)
    if edge or face or alpha is not None:
        with heavy_imports("matplotlib.colors"):
            from matplotlib.colors import to_rgba
        colour = line.get_color()

        def rgba(c: str | None, a: float = 1.0) -> Any:
            try:
                return to_rgba(c or colour, a)
            except ValueError:  # a stored colour matplotlib cannot read: the line's own
                return to_rgba(colour, a)

        line.set_markeredgecolor(rgba(edge))
        # An open glyph has no fill on the canvas (plus, cross, and the star, an
        # asterisk there): leave matplotlib's face alone (gap audit 4 review L3).
        if spec.get("marker_fill") != "hollow" and line.get_marker() not in _OPEN:
            line.set_markerfacecolor(rgba(face, 1.0 if alpha is None else alpha))
    if every is not None:
        line.set_markevery(_skip_indices(line, every))
    apply_symbol_look(line, spec)  # item 55: an inside and a jitter; last, it reads the colours
