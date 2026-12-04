"""Line transparency for the publication renderer (plan item 55, Origin's Line > Transparency).

Wire key ``line_alpha`` (0 <= a < 1): the opacity of the connecting STROKE only. Symbols keep
their own (``marker_alpha``); a fill keeps its own translucency. The export half of the canvas'
``uplotSeries`` rule (``lib/lineStyleSanitize.validLineAlpha``: both accept the same values).

matplotlib's ``alpha`` would also fade the markers, so the alpha goes into the line's COLOUR (an
RGBA tuple) and the marker face and edge are pinned to the opaque colour they had. A series that
draws no stroke (``linestyle`` none, width 0) or bars is left alone. Applied last, after every
other style that reads the line's colour, so the colour handed on to a fill or a legend is the
opaque one.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["apply_line_alpha", "line_alpha"]

_NO_STROKE = ("None", "none", "", " ")


def line_alpha(spec: Mapping[str, Any] | None) -> float | None:
    """The valid ``line_alpha`` of a style (0 <= a < 1), else None (opaque)."""
    if not isinstance(spec, Mapping) or spec.get("bars"):
        return None
    v = spec.get("line_alpha")
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        return None
    a = float(v)
    return a if math.isfinite(a) and 0.0 <= a < 1.0 else None


def apply_line_alpha(line: Any, spec: Mapping[str, Any] | None) -> None:
    """Fade the stroke of an already-drawn ``Line2D`` to the style's ``line_alpha``."""
    a = line_alpha(spec)
    if a is None or not hasattr(line, "set_markerfacecolor"):
        return
    if line.get_linestyle() in _NO_STROKE or not line.get_linewidth() > 0:
        return
    with heavy_imports("matplotlib.colors"):
        from matplotlib.colors import to_rgba
    base = line.get_color()
    face = line.get_markerfacecolor()
    edge = line.get_markeredgecolor()
    line.set_color(to_rgba(base, a))
    line.set_markerfacecolor(base if face == "auto" else face)
    line.set_markeredgecolor(base if edge == "auto" else edge)
