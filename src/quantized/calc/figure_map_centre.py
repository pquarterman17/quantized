"""Centre a 2-D map's frame, colour bar and labels on the page.

``fig.colorbar(ax=ax)`` pins the parent axes against the bar (``panchor`` 1.0), so a map held
to equal aspect that is narrow or short (one VSANS panel) leaves its box a sliver at the right
edge of the figure with the rest of the page empty, and the bar keeps its allotted slot far from
a map that is much smaller than that slot. After the layout has settled this puts the bar right
beside the map's drawn box and moves the whole group (frame, tick labels, titles, bar) so the
margins are equal. The page, the aspect and every size are left as they are.
"""

from __future__ import annotations

from typing import Any

from matplotlib.transforms import Bbox

__all__ = ["centre_map_group"]

_GAP_IN = 0.12  # between the map's outer labels and its bar, in inches


def _frac(fig: Any, ax: Any, renderer: Any) -> Bbox:
    box: Bbox = ax.get_tightbbox(renderer).transformed(fig.transFigure.inverted())
    return box


def centre_map_group(fig: Any, ax: Any, *, attach_bar: bool) -> None:
    """Put ``fig``'s other axes (the colour bar) against ``ax`` when ``attach_bar`` (a bar the
    layout placed; a look bar is already placed), then centre the group on the page."""
    bars = [a for a in fig.axes if a is not ax]
    renderer = fig.canvas.get_renderer()
    ax.apply_aspect()
    box = ax.get_position(original=False)
    ax.set_position(box)  # the drawn box is the box: nothing re-anchors it at draw time
    if attach_bar:
        gap = _GAP_IN / fig.get_size_inches()[0]
        title = ax.title
        title.set_visible(False)  # a title wider than a narrow map is no edge of it
        edge = _frac(fig, ax, renderer).x1 + gap
        title.set_visible(True)
        for bar in bars:
            bar.apply_aspect()
            p = bar.get_position(
                original=False
            )  # the box it is drawn in, not the slot it was given
            bar.set_aspect("auto")
            bar.set_box_aspect(None)
            bar.set_position((edge, box.y0 + box.height / 2 - p.height / 2, p.width, p.height))
    group = _frac(fig, ax, renderer)
    for bar in bars:
        group = Bbox.union([group, _frac(fig, bar, renderer)])
    dx = 0.5 - (group.x0 + group.x1) / 2
    dy = 0.5 - (group.y0 + group.y1) / 2
    for a in (ax, *bars):
        p = a.get_position(original=False)
        a.set_position((p.x0 + dx, p.y0 + dy, p.width, p.height))
