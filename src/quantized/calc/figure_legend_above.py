"""An imported legend's layout: above its axes, and in the columns of Origin's text.

On the wire it is a frame anchor (``legend.loc`` ``axes``) whose second number is negative:
``anchor = [align, -columns]``. ``align`` 0, 0.5 or 1 puts the legend's left edge, centre or
right edge on the frame's; ``columns`` are the entries of one line of Origin's legend text, filled
row by row. A frame-anchored legend inside the axes never has a negative second number.

A legend inside its frame may state ``columns`` on its own, filled row by row the same way.

Pure layer: dicts and lists.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = [
    "COMPACT",
    "above_columns",
    "above_kwargs",
    "lift_above_legends",
    "row_columns",
    "row_major",
]

# Origin sets a row tighter than matplotlib does (ems of the legend's text)
COMPACT = {"columnspacing": 0.8, "handlelength": 1.2, "handletextpad": 0.4}
_LIFT = 1.02  # the anchor's height, axes fraction: ``legend_kwargs``' "outside top"
_LOCS = {0.0: "lower left", 0.5: "lower center", 1.0: "lower right"}


def above_columns(legend: Mapping[str, Any] | None) -> int:
    """The columns of a legend that stands above its axes, 0 for any other legend."""
    if not legend or legend.get("loc") != "axes":
        return 0
    anchor = legend.get("anchor")
    if not anchor or not float(anchor[1]) <= -1:
        return 0
    return min(6, int(-float(anchor[1])))


def row_columns(legend: Mapping[str, Any] | None) -> int:
    """The columns of a legend whose rows read row by row, 0 when it states none."""
    if not legend:
        return 0
    stated = legend.get("columns")
    return above_columns(legend) or (min(6, int(stated)) if isinstance(stated, int) else 0)


def above_kwargs(legend: Mapping[str, Any]) -> dict[str, Any]:
    """The ``ax.legend`` placement of a legend for which :func:`above_columns` is not 0."""
    align = min(_LOCS, key=lambda a: abs(a - float(legend["anchor"][0])))
    return {
        "loc": _LOCS[align],
        "bbox_to_anchor": (align, _LIFT),
        "borderaxespad": 0.0,
        "ncols": above_columns(legend),
        **COMPACT,
    }


def fit_columns(ax: Any, legend: Any) -> None:
    """A row of columns inside its axes that runs past their right edge is set in smaller text
    (to 70 %) and moved left, so it never stands on the tick numbers beside the plot."""
    with heavy_imports("quantized.calc.figure_legend_row"):  # loads matplotlib: not at startup
        from quantized.calc.figure_legend_row import reflow

    size = float(legend._fontsize)
    for scale in (0.9, 0.8, 0.7):
        if legend.get_window_extent().width <= ax.get_window_extent().width:
            break
        reflow(legend, size * scale, legend._ncols)
        legend.set_loc(legend._loc)  # the new box stands where the old one did
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    past = box.x1 - frame.x1
    if past > 0 and legend._bbox_to_anchor is not None:
        at = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        shift = min(past, max(0.0, box.x0 - frame.x0)) / frame.width
        legend.set_bbox_to_anchor((at.x0 - shift, at.y0), transform=ax.transAxes)


def row_major(handles: Sequence[Any], columns: int) -> list[Any]:
    """``handles`` reordered so that matplotlib, which fills a legend column by column, reads them
    row by row."""
    return [h for k in range(columns) for h in handles[k::columns]]


def lift_above_legends(fig: Any) -> None:
    """A legend above its frame stands over what an axis drew there too: a factor, or the tick
    numbers and title of a top axis (X and Y exchanged). Nothing crossed, nothing moves."""
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is None:
            continue
        renderer = fig.canvas.get_renderer()
        box, frame = legend.get_window_extent(renderer), ax.get_window_extent(renderer)
        if box.y0 < frame.y1 or frame.height <= 0:  # not above the frame
            continue
        fig.draw_without_rendering()  # the layout and the top axis' texts, where they will be
        box, frame = legend.get_window_extent(renderer), ax.get_window_extent(renderer)
        tops = [
            b.y1
            for other in fig.axes
            for text in (
                *other.xaxis.get_ticklabels(which="both"),
                other.xaxis.label,
                other.xaxis.get_offset_text(),
                other.yaxis.get_offset_text(),
            )
            if text.get_visible()
            and text.get_text()
            and (b := text.get_window_extent(renderer)).overlaps(box)
        ]
        if tops:
            at = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
            rise = (max(tops) - box.y0 + 2.0) / frame.height
            legend.set_bbox_to_anchor((at.x0, at.y0 + rise), transform=ax.transAxes)
