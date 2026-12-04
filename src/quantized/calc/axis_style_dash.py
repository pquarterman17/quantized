"""The dash of a grid line for matplotlib: the first kinds (solid, dash, dot) keep their old
points, the newer ones are the shared dash list's (``calc.figure_dash``) at the line's own width.

Split out of ``calc.axis_style`` so ``calc.axis_labels`` (a special tick's own grid line) draws
the same dashes as the axis grid.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_dash import dash_pattern

__all__ = ["DASHES", "grid_linestyle"]

# Dash patterns in points -- the screen's `GRID_DASH` (in px at 96/72).
DASHES: dict[str, tuple[float, tuple[float, float]] | str] = {
    "solid": "-",
    "dash": (0.0, (4.0, 2.5)),
    "dot": (0.0, (1.0, 2.0)),
}


def grid_linestyle(kind: Any, linewidth: float) -> Any:
    """matplotlib's linestyle for grid dash ``kind`` drawn ``linewidth`` points wide."""
    name = str(kind)
    if name in DASHES:
        return DASHES[name]
    pattern = dash_pattern(name, None, linewidth)
    if pattern is None:
        return "-"
    return (0.0, tuple(d / max(linewidth, 1e-6) for d in pattern))
