"""Room for a title that came with an imported Origin graph, once the layout has settled (F-1614).

``figure_layout`` solves the layout again at save time when some text sticks out of the page. That
one solve can move a wrapped title it did not count: ``LSA_fig6`` Graph8 at 3.5 in lost the whole
first line of its title to a legend a hair too wide. For an imported title only
(``overrides["title_imported"]``, set by the app for the title of the page it shows) the plot's
top edge is then lowered until the title is on the page. Every other figure is left as it was.

The lower plot is taken only when nothing else gets worse: no title on another text, no two other
texts on each other that were apart (the numbers of the axes, the legend's rows), and the plot at
least :data:`FLOOR` of the height it had. Else the figure stays as it was, its title off the page.

Pure layer: mutates the given figure's axes positions.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_tick_fit import drawn_ticks
from quantized.calc.figure_title_fit import FLOOR
from quantized.calc.figure_title_score import PAGE_MARGIN_PT, title_artists

__all__ = ["seat_imported_title", "text_on_text"]

_TOUCH_PX = 1.0


def text_on_text(fig: Any) -> tuple[set[tuple[str, str]], bool]:
    """The pairs of texts of the figure that lie on each other, and whether a title is in one."""
    fig.draw_without_rendering()  # a legend's rows and a title find their place when drawn
    renderer = fig.canvas.get_renderer()
    texts: list[tuple[bool, Any]] = []
    for ax in fig.axes:
        if not ax.get_visible():
            continue
        texts += [(True, t) for t in title_artists(ax)]
        texts += [(False, t) for t in [*drawn_ticks(ax.xaxis), *drawn_ticks(ax.yaxis)]]
        legend = ax.get_legend()
        if legend is not None and legend.get_visible():
            texts += [(False, t) for t in [legend.get_title(), *legend.get_texts()]]
    boxes = [
        (title, t.get_text(), t.get_window_extent(renderer))
        for title, t in texts
        if t.get_visible() and t.get_text().strip()
    ]
    on = [
        (p, q)
        for i, p in enumerate(boxes)
        for q in boxes[i + 1 :]
        if min(p[2].x1, q[2].x1) - max(p[2].x0, q[2].x0) > _TOUCH_PX
        and min(p[2].y1, q[2].y1) - max(p[2].y0, q[2].y0) > _TOUCH_PX
    ]
    return {(p[1], q[1]) for p, q in on}, any(p[0] or q[0] for p, q in on)


def _over_the_top(fig: Any) -> float:
    """How far the highest plot title stands above the page (pixels; 0 or less: it is on it)."""
    fig.draw_without_rendering()
    renderer = fig.canvas.get_renderer()
    tops = [
        ax.title.get_window_extent(renderer).y1
        for ax in fig.axes
        if ax.get_visible() and ax.title.get_visible() and ax.title.get_text().strip()
    ]
    return float(max(tops, default=0.0) - fig.bbox.height)


def seat_imported_title(fig: Any, ov: Mapping[str, Any]) -> None:
    """Lower the plot's top edge under an imported title that is off the page (module docstring)."""
    if not ov.get("title_imported") or (over := _over_the_top(fig)) <= 0:
        return
    before, _ = text_on_text(fig)
    was = [(ax, ax.get_position(original=True), ax.get_position()) for ax in fig.axes]
    foot = min(at.y0 for _, _, at in was)
    high = max(at.y1 for _, _, at in was) - foot
    keep = 1.0 - (over + PAGE_MARGIN_PT * fig.dpi / 72.0) / (high * fig.bbox.height)
    if keep < FLOOR:
        return
    for ax, original, active in was:  # every axes: a second Y axis, a colour bar, a broken axis
        for box, which in ((original, "original"), (active, "active")):
            y0, y1 = (foot + (y - foot) * keep for y in (box.y0, box.y1))
            ax.set_position((box.x0, y0, box.width, y1 - y0), which=which)
    pairs, on_title = text_on_text(fig)
    if on_title or not pairs <= before or _over_the_top(fig) > 0:
        for ax, original, active in was:
            ax.set_position(original, which="original")
            ax.set_position(active, which="active")
