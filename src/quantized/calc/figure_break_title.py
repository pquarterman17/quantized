"""Keep an x-break row's x title off its tick labels (pure layer: matplotlib only).

The row has no layout engine (``figure_break``: ``default_tight=False``), so its x title
(``fig.supxlabel``) sits at the figure's bottom edge whatever the tick labels above it need. On a
small page, or with a long title that wraps its font, the title was printed over the labels of
the last ticks. Only when the two meet is the row moved: its plots rise by the overlap (plus a
small gap) and lose that much height. A row whose title is clear is left exactly as it was.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = ["keep_xlabel_clear", "keep_ylabel_clear"]

_GAP_PX = 3.0
_ROUNDS = 3  # moving the plots moves their tick labels with them, never the title


def keep_xlabel_clear(fig: Any, axes: Sequence[Any], label: Any) -> None:
    """Raise ``axes`` until ``label`` (the figure's x title) is below every tick label."""
    if label is None or not label.get_text():
        return
    renderer = fig.canvas.get_renderer()
    for _ in range(_ROUNDS):
        fig.canvas.draw()
        title = label.get_window_extent(renderer)
        # the tick labels' own bottom edge (the axis tight box would count a title too)
        ticks = [t.get_window_extent(renderer) for ax in axes for t in ax.get_xticklabels()
                 if t.get_visible() and t.get_text()]
        if not ticks:
            return
        low = min(float(b.y0) for b in ticks)
        if title.y1 <= low:
            return  # clear: the row stays exactly as it was
        gap = title.y1 + _GAP_PX - low
        h = float(fig.bbox.height)
        for ax in axes:
            x0, y0, w, ht = ax.get_position().bounds
            ax.set_position((x0, y0 + gap / h, w, max(ht - gap / h, 0.05)))


_MIN_Y_PT = 6.0
_Y_GAP_PX = 6.0  # between the end of a Y title and the plot title, at the figure's own dpi


def keep_ylabel_clear(fig: Any, ylabel: Any, title: Any) -> None:
    """A long Y title runs past the top of its plot: its end must keep a small real gap
    (:data:`_Y_GAP_PX`, every way) from the plot title, so it is set a half point smaller until it
    does (down to :data:`_MIN_Y_PT`). A title already clear is left exactly as it was."""
    if ylabel is None or title is None or not ylabel.get_text() or not title.get_text():
        return
    renderer = fig.canvas.get_renderer()
    fig.canvas.draw()
    while ylabel.get_fontsize() > _MIN_Y_PT:
        top, below = ylabel.get_window_extent(renderer), title.get_window_extent(renderer)
        if not top.padded(_Y_GAP_PX).overlaps(below):
            return
        ylabel.set_fontsize(ylabel.get_fontsize() - 0.5)
        fig.canvas.draw()
