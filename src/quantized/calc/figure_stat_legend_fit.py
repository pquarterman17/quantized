"""A statistics page's outside colour legend fits the export's width (a 3.5 in column).

The legend sits above the plot in one or two rows at the style's text size. With long entries
("Fragmented lane change (1 m/s)") at a small export the row is wider than the page and the page
edge cuts it. It is made again at a smaller text size, in steps, down to ``MIN_SCALE`` of the
style's (the rows stay as asked, so the title pad of the caller still clears it). Pure layer.
"""

from __future__ import annotations

from typing import Any

__all__ = ["MIN_SCALE", "fit_outside_legend"]

MIN_SCALE = 0.6
_STEP = 0.92
_MARGIN_FRACTION = 0.14  # the left room tick labels and the axis title take, of the figure width
_RIGHT_PT = 4.0


def _fits(leg: Any, renderer: Any, fig: Any) -> bool:
    box = leg.get_window_extent(renderer)
    left = _MARGIN_FRACTION * fig.bbox.width
    return bool(box.width <= fig.bbox.width - left - _RIGHT_PT * fig.dpi / 72.0)


def fit_outside_legend(ax: Any, make: Any, base_pt: float) -> Any:
    """The legend of ``ax`` made by ``make(fontsize)`` at the largest size that fits.

    ``make`` removes the old legend and draws a new one at ``fontsize`` points; returns the
    legend. The first that fits, else the smallest tried."""
    fig = ax.figure
    renderer = fig.canvas.get_renderer()
    leg = make(base_pt)
    size = base_pt
    while not _fits(leg, renderer, fig) and size * _STEP >= base_pt * MIN_SCALE:
        size *= _STEP
        leg = make(size)
    return leg
