"""The column counts worth a try for a legend that has to fit a room (``figure_legend_placed``).

Pure layer: a drawn matplotlib legend in, counts out.
"""

from __future__ import annotations

from typing import Any

__all__ = ["counts", "least_over"]


def counts(legend: Any, rend: Any, cols: int, room: tuple[float, float]) -> list[int]:
    """The column counts worth a try at the present text size, by one measured layout: the stated
    ``cols`` first, then fewer, then more. Those that run over the room by more than a tenth are
    left out, and of the greater ones with the same number of rows all but the first."""
    n = max(1, len(legend.get_texts()))
    box, now = legend.get_window_extent(rend), max(1, int(legend._ncols))
    row, col = float(box.height) / -(-n // now), float(box.width) / now
    out: list[int] = []
    for c in (*range(min(cols, n), 0, -1), *range(cols + 1, n + 1)):
        rows = -(-n // c)
        if c > cols and any(d > cols and -(-n // d) == rows for d in out):
            continue
        if col * c <= 1.1 * room[0] and row * rows <= 1.1 * room[1]:
            out.append(c)
    return out[:6]


def least_over(legend: Any, rend: Any, room: tuple[float, float]) -> int:
    """The column count whose box runs over the room the least, of those whole on the page if any
    is (a name off the page is lost; one over an axis number is not)."""
    n = max(1, len(legend.get_texts()))
    box, now = legend.get_window_extent(rend), max(1, int(legend._ncols))
    row, col = float(box.height) / -(-n // now), float(box.width) / now
    page = legend.figure.bbox

    def over(c: int, width: float, height: float) -> float:
        return max(col * c / max(width, 1.0), row * -(-n // c) / max(height, 1.0))

    return min(range(1, n + 1), key=lambda c: (
        over(c, page.width, page.height) > 1.0, over(c, *room), c))
