"""Draw a series' connecting stroke along a curve that is not its rows (a B-spline over them).

A B-spline does not pass through the rows, so ``markevery`` cannot place the markers on it.
The ``Line2D`` therefore keeps the ROWS (markers, legend handle, symbol details, the
autoscale: the curve lies in the rows' hull) and its draw is wrapped: the stroke is drawn from
a clone that carries the dense curve in data coordinates, the symbols from the line itself
with its stroke switched off. Same idea as ``figure_line_style.apply_line_style``, which does
not apply to a connected series.

Pure layer: no fastapi/pydantic imports.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.heavy_import import heavy_imports

__all__ = ["stroke_with_curve"]


def stroke_with_curve(line: Any, cx: NDArray[np.float64], cy: NDArray[np.float64]) -> None:
    """Make ``line`` stroke the curve ``(cx, cy)`` (NaN breaks it) instead of joining its rows."""
    if not hasattr(line, "draw"):
        return
    with heavy_imports("matplotlib.lines"):
        from matplotlib.lines import Line2D
    original: Callable[[Any], None] = line.draw

    def draw(renderer: Any) -> None:
        if not line.get_visible():
            return
        clone = Line2D(cx, cy)
        clone.update_from(line)
        clone.set_marker("None")
        clone.set_transform(line.get_transform())
        clone.axes = line.axes
        clone.set_figure(line.figure)
        clone.set_clip_path(line.get_clip_path()) if line.get_clip_path() is not None else None
        clone.draw(renderer)
        saved = line.get_linestyle()
        line.set_linestyle("None")
        try:
            original(renderer)
        finally:
            line.set_linestyle(saved)

    line.draw = draw
