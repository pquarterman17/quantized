"""The room round a polar plot's circle: its radial title off the angle labels, its texts whole.

``tight_layout`` measures the circle where it stands in the middle of its slot, and the circle
changes size with the slot. So one pass can leave a radial title, or the angle labels on the side
away from a legend, past the edge of the page; nothing here draws the figure to find that out.

Pure layer: mutates the passed matplotlib axes.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from quantized.calc.figure_legend_outside import (
    clear_tick_labels,
    fit_outside_legend,
    keep_on_page,
)
from quantized.calc.figure_legend_placed import KEEP, by_rule, seat_by_place
from quantized.calc.figure_legend_texts import axes_texts

__all__ = ["beside_with_title", "circle_layout", "clear_radial_title", "seat_beside"]

_PASSES = 4  # the texts keep their size as the circle changes: one is enough but for rounding
_GAP_PT = 3.0  # between the radial title and the angle label it clears


def clear_radial_title(fig: Any, ax: Any) -> None:
    """The radial title stands left of every angle label: matplotlib places it from the circle
    alone, so a long one printed over "180". The pad grows by the overlap, measured (points)."""
    if not ax.get_ylabel():
        return
    rend = fig.canvas.get_renderer()
    ax.apply_aspect()
    for axis in (ax.xaxis, ax.yaxis):  # places the numbers and the title: no draw of the figure
        axis.get_tightbbox(rend)
    title = ax.yaxis.label.get_window_extent(rend)
    hit = [
        box.x0 for t in ax.get_xticklabels()
        if t.get_text() and (box := t.get_window_extent(rend)).overlaps(title)
    ]
    if hit:
        over = (float(title.x1) - float(min(hit))) * 72.0 / fig.dpi
        ax.yaxis.labelpad += over + _GAP_PT


def circle_layout(fig: Any, ax: Any) -> Callable[[], None]:
    """The layout of a polar plot, the same whatever was laid out before: ``tight_layout`` reads the
    room round a circle from the slot it stands in, so a second pass on its own result lets the
    circle grow over the page."""
    pars = fig.subplotpars
    start = {k: getattr(pars, k) for k in ("left", "right", "bottom", "top")}

    def lay() -> None:
        fig.subplots_adjust(**start)
        fig.tight_layout()
        _circle_on_page(fig, ax)

    return lay


def _circle_on_page(fig: Any, ax: Any) -> None:
    """After a layout: what the plot draws past the left or right edge of the page (its radial
    title, an angle label, the room of a legend that has a place of its own) comes back onto it.
    The circle moves into the room free on the other side, and gets smaller only by what that room
    does not give. A plot with neither such a title nor such a legend stays as laid out."""
    legend = ax.get_legend()
    placed = legend is not None and (
        by_rule(legend) or getattr(legend, "_qz_above", None) is not None
    )
    if not (ax.get_ylabel() or placed):
        return
    rend, wide = fig.canvas.get_renderer(), float(fig.bbox.width)
    edge = rend.points_to_pixels(float(ax.yaxis.label.get_fontsize()) * 0.5)
    own = [
        a for a in ax.get_default_bbox_extra_artists()
        if a is not legend or (placed and legend.get_in_layout())
    ]
    for _ in range(_PASSES):
        ax.apply_aspect()
        box, circle = ax.get_tightbbox(rend, bbox_extra_artists=own), ax.get_window_extent(rend)
        if box.x0 >= edge - 0.5 and box.x1 <= wide - edge + 0.5:
            return
        before, after = float(circle.x0 - box.x0), float(box.x1 - circle.x1)  # its texts' widths
        size = min(float(circle.width), max(0.02 * wide, wide - 2 * edge - before - after))
        at = min(max(float(circle.x0), edge + before), wide - edge - after - size)
        slot = ax.get_position(True)
        ax.set_position((at / wide, slot.y0, size / wide, slot.height))


def seat_beside(drawn: Any, legend: Mapping[str, Any] | None) -> None:
    """Have the ``drawn`` legend, hung beside the circle, stand by the rule of placed legends: at
    the point of the frame or of the page the override ``legend`` names, else right of the
    circle."""
    loc, anchor = (legend or {}).get("loc"), (legend or {}).get("anchor") or (0.5, 0.5)
    x, y = float(anchor[0]), float(anchor[1])
    if loc == "axes":
        seat_by_place(drawn, (x, y, 0.0, 0.0))
    elif loc == "custom":
        seat_by_place(drawn, (x, 1.0 - y, 0.5, 0.5), paged=True)
    else:
        seat_by_place(drawn, (1.05, 0.0, 0.0, 0.0))


def _width(ax: Any, rend: Any) -> float:
    ax.apply_aspect()
    return float(ax.get_window_extent(rend).width)


def beside_with_title(fig: Any, ax: Any, lay: Callable[[], None]) -> bool:
    """Lay out a plot that has a radial title and a legend beside its circle. Whether both have
    their room: the legend is whole on the page, covers no text and leaves the circle ``KEEP`` of
    the size it has without it."""
    legend, rend, page = ax.get_legend(), fig.canvas.get_renderer(), fig.bbox
    legend._qz_full = (float(legend._fontsize), int(legend._ncols))
    legend.set_in_layout(False)
    lay()
    alone = _width(ax, rend)
    legend.set_in_layout(True)
    fit_outside_legend(fig, legend)
    lay()
    if clear_tick_labels(fig, legend):
        lay()
    keep_on_page(fig, legend)
    _circle_on_page(fig, ax)
    if _width(ax, rend) < KEEP * alone:
        return False
    box = legend.get_window_extent(rend)
    if box.x0 < -0.5 or box.y0 < -0.5 or box.x1 > page.width + 0.5 or box.y1 > page.height + 0.5:
        return False
    return not any(box.x0 < b[2] and b[0] < box.x1 and box.y0 < b[3] and b[1] < box.y1
                   for b in axes_texts(ax, rend))
