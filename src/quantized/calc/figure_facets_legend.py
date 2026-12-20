"""The legends of a faceted figure fit their panels, or one legend beside the grid takes over.

A legend taller than its panel stood over the panel's title and the page, and the layout squeezed
the panels to make room for it. :func:`lay_out_facets` lays the grid out without the legends. When
each fits its panel nothing else happens. When one does not, and the panels' legends are the same or
can be read as one (:func:`figure_page_shared.add_page_legend`), that one stands right of the grid.
Panels whose legends disagree keep their own, in more columns or smaller text. Pure layer.
"""

from __future__ import annotations

from typing import Any

from quantized.calc.figure_legend_outside import fit_outside_legend
from quantized.calc.figure_legend_row import reflow
from quantized.calc.figure_page_shared import add_page_legend, legend_look
from quantized.calc.figure_text_fonts import style_legend
from quantized.calc.figure_title_fit import MIN_PT
from quantized.calc.figure_warnings import note_figure_warning

__all__ = ["lay_out_facets"]

_GAP_PT = 6.0
_TOO_BIG = (
    "A panel's legend has more names than the panel has room for; "
    "enlarge the figure or hide the legend."
)


def lay_out_facets(
    fig: Any, axes: list[Any], rect: Any = None, fonts: Any = None, *, first_is_key: bool = False
) -> None:
    """``fig.tight_layout(rect=rect)`` for a grid of panels, and their legends made to fit.
    ``first_is_key``: the first panel's legend is the key of every panel."""
    legends = [leg for ax in axes if (leg := ax.get_legend()) is not None]
    for leg in legends:
        leg.set_in_layout(False)
    fig.tight_layout(rect=rect)
    big = [leg for leg in legends if not _inside(fig, leg)]
    if big:
        size = float(legends[0]._fontsize)
        same = first_is_key or (
            len(legends) == len(axes) and all(_rows(g) == _rows(legends[0]) for g in legends)
        )
        if same:
            _move_to_page(fig, legends)
        if same or add_page_legend(fig):
            _beside_grid(fig, axes, fig.legends[-1], size, rect, fonts)
            return
        for leg in big:
            _fit_inside(fig, leg)
    for leg in legends:
        leg.set_in_layout(True)


def _inside(fig: Any, leg: Any) -> bool:
    box, frame = leg.get_window_extent(fig.canvas.get_renderer()), leg.axes.bbox
    return bool(box.width <= frame.width and box.height <= frame.height)


def _rows(leg: Any) -> list[tuple[str, Any]]:
    return [
        (t.get_text(), legend_look(h))
        for t, h in zip(leg.get_texts(), leg.legend_handles, strict=True)
    ]


def _move_to_page(fig: Any, legends: list[Any]) -> None:
    """One copy of the legend every panel has (as clear as the panels' own were)."""
    names = [t.get_text() for t in legends[0].get_texts()]
    handles = list(legends[0].legend_handles)
    for leg in legends:
        leg.remove()
    fig.legend(handles, names, frameon=False)


def _beside_grid(
    fig: Any, axes: list[Any], leg: Any, size: float, rect: Any, fonts: Any
) -> None:
    style_legend(leg, fonts)
    reflow(leg, size, 1)
    leg.set_loc("center right")
    leg.set_in_layout(False)
    x0, y0, x1, y1 = rect or (0.0, 0.0, 1.0, 1.0)
    rend, page = fig.canvas.get_renderer(), fig.bbox
    top = fig._suptitle
    if top is not None and top.get_text():  # the figure's title keeps its own row
        y1 = min(y1, float(top.get_window_extent(rend).y0) / page.height)
    leg.set_bbox_to_anchor((x1, (y0 + y1) / 2), transform=fig.transFigure)
    fit_outside_legend(fig, leg, taken=(1.0 - (y1 - y0)) * page.height)
    gap = rend.points_to_pixels(_GAP_PT)
    right = (float(leg.get_window_extent(rend).x0) - gap) / page.width
    fig.tight_layout(rect=(x0, rect[1] if rect else 0.0, right, rect[3] if rect else 1.0))
    shown = [ax.get_position() for ax in axes]
    middle = (min(b.x0 for b in shown) + max(b.x1 for b in shown)) / 2
    for text in (fig._suptitle, fig._supxlabel):
        if text is not None:
            text.set_x(middle)


def _fit_inside(fig: Any, leg: Any) -> None:
    n, size = len(leg.get_texts()), float(leg._fontsize)
    leg.set_loc("upper right")  # a placed legend: the save step fits automatic ones its own way
    for scale in (1.0, 0.9, 0.8, 0.7, 0.6):
        for ncol in (1, 2, 3, 4):
            if ncol <= n:
                reflow(leg, max(MIN_PT, size * scale), ncol)
                if _inside(fig, leg):
                    return
    note_figure_warning(_TOO_BIG)
