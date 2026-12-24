"""A legend standing inside a polar plot's square: the square's corners hold the angle labels and
the circle holds the radius numbers, so it takes the corner that is clear of them.

Pure layer: mutates the passed matplotlib legend.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_legend_row import reflow

__all__ = ["off_polar_labels"]

_GAP = 2.0  # pixels kept between the legend and a label
# (matplotlib's loc code, the corner of the frame it stands in)
_CORNERS = ((2, 0.0, 0.98), (3, 0.0, 0.02), (1, 1.0, 0.98), (4, 1.0, 0.02))
_SCALES = (1.0, 0.85, 0.75)  # of the size it came with, when no corner is clear at that one


def off_polar_labels(legend: Any, rend: Any) -> None:
    """Stand ``legend`` in the first corner, its own side first, where it is clear of every label,
    moving towards the middle if that does it; else smaller; else where it covers the fewest
    angle labels, then the fewest radius numbers."""
    ax = legend.axes
    frame = ax.get_window_extent(rend)
    angles = [t.get_window_extent(rend) for t in ax.get_xticklabels() if t.get_text()]
    radii = [t.get_window_extent(rend) for t in ax.get_yticklabels() if t.get_text()]
    right = legend._loc == 1
    corners = sorted(_CORNERS, key=lambda c: (c[1] > 0.5) != right)
    size, cols = float(legend._fontsize), int(legend._ncols)
    best: tuple[tuple[int, int], float, int, float, float] | None = None

    def place(loc: int, x: float, y: float) -> None:
        legend.set_loc(loc)
        legend.set_bbox_to_anchor((x, y), transform=ax.transAxes)

    def covered() -> tuple[int, int]:
        box = legend.get_window_extent(rend)
        return sum(map(box.overlaps, angles)), sum(map(box.overlaps, radii))

    for scale in _SCALES:
        reflow(legend, size * scale, cols)
        for loc, x, y in corners:
            at_x, at_y = x, y
            for _ in range(4):  # the corner itself, then pushed off what it covers
                place(loc, at_x, at_y)
                box = legend.get_window_extent(rend)
                if (at_x, at_y) != (x, y) and not (  # pushed out of the square: not inside
                    frame.x0 - _GAP <= box.x0 and box.x1 <= frame.x1 + _GAP
                    and frame.y0 - _GAP <= box.y0 and box.y1 <= frame.y1 + _GAP
                ):
                    break
                score = covered()
                if score == (0, 0):
                    return
                if best is None or score < best[0]:
                    best = (score, size * scale, loc, at_x, at_y)
                hit = next(b for b in (*angles, *radii) if b.overlaps(box))
                dx = hit.x1 - box.x0 + _GAP if x < 0.5 else hit.x0 - box.x1 - _GAP
                dy = hit.y1 - box.y0 + _GAP if y < 0.5 else hit.y0 - box.y1 - _GAP
                if abs(dx) <= abs(dy):
                    at_x += float(dx / frame.width)
                else:
                    at_y += float(dy / frame.height)
    if best is not None:
        reflow(legend, best[1], cols)
        place(best[2], best[3], best[4])
