"""The map's polygon ROI outline: the closed ring the screen and the export both draw.

Pure (no matplotlib). The canvas draws the closed polygon the Polygon tool made
(``Stage/MapPolygonOverlay.tsx``); the vector export draws the same outline
(``calc/figure_map_polygon.py``). Whether a vertex list is a drawable polygon, and
the ring that is drawn, are decided here and in ``lib/roiPolygon.ts``'s
``polygonRing`` / ``closeProblem``, pinned against each other by
``tests/fixtures/wire/map_polygon_outline.json``.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

__all__ = ["MIN_VERTICES", "check_polygon", "polygon_ring"]

MIN_VERTICES = 3  # as lib/roiPolygon.ts MIN_VERTICES


def _signed_area(points: Sequence[Sequence[float]]) -> float:
    """Shoelace sum (twice the signed area), as ``signedArea`` in lib/roiPolygon.ts."""
    total = 0.0
    n = len(points)
    for i in range(n):
        x0, y0 = points[i][0], points[i][1]
        x1, y1 = points[(i + 1) % n][0], points[(i + 1) % n][1]
        total += x0 * y1 - x1 * y0
    return total / 2.0


def check_polygon(points: Sequence[Sequence[float]] | None) -> None:
    """Refuse a vertex list that is not a closed polygon (``None`` is no polygon).

    The same reasons as the canvas' ``closeProblem``: fewer than three vertices, a
    vertex that is not a finite number, or vertices on a line (no area)."""
    if points is None:
        return
    if len(points) < MIN_VERTICES:
        raise ValueError(f"a polygon needs at least {MIN_VERTICES} vertices ({len(points)} given)")
    for p in points:
        if len(p) != 2:
            raise ValueError("every polygon vertex is an [x, y] pair")
        if not (math.isfinite(p[0]) and math.isfinite(p[1])):
            raise ValueError("a polygon vertex is not a finite number")
    if _signed_area(points) == 0:
        raise ValueError("the polygon vertices lie on a line, so they enclose no area")


def polygon_ring(points: Sequence[Sequence[float]]) -> list[tuple[float, float]]:
    """The outline as drawn: the vertices in order, closed by repeating the first."""
    check_polygon(points)
    ring = [(float(p[0]), float(p[1])) for p in points]
    return [*ring, ring[0]]
