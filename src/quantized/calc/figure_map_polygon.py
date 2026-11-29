"""The map's polygon ROI outline in the vector export.

The canvas shows the closed polygon the Polygon tool drew over the map
(``Stage/MapPolygonOverlay.tsx``: a filled outline in the accent colour); the figure
draws the same outline in data coordinates. The ring and its validity come from
:mod:`quantized.calc.map_polygon`, pinned against the screen by
``tests/fixtures/wire/map_polygon_outline.json``. Like the slice marks, the axis limits
are restored afterwards so the outline never widens the frame.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from matplotlib import patheffects

from quantized.calc.map_polygon import check_polygon, polygon_ring

__all__ = ["check_polygon", "draw_polygon"]


def draw_polygon(ax: Any, points: Sequence[Sequence[float]] | None) -> None:
    """Draw the closed outline (nothing for ``None``): a solid line with a dark halo,
    so it reads over every colormap."""
    if points is None:
        return
    ring = polygon_ring(points)
    xlim, ylim = ax.get_xlim(), ax.get_ylim()
    line = ax.plot(
        [p[0] for p in ring], [p[1] for p in ring], color="white", lw=1.5, solid_joinstyle="miter",
        path_effects=[patheffects.withStroke(linewidth=3.0, foreground="black")],
    )[0]
    line.set_gid("map-polygon-roi")
    ax.set_xlim(xlim)
    ax.set_ylim(ylim)
