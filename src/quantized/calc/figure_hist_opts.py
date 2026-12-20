"""Export side of the Stat histogram's opt-in extras (``calc.statplots_hist_opts``): the fitted
curve and the cumulative-percent line on a right axis, with their legend rows. The screen twin is
``Stage/statHistCumulative.ts``; both draw the SAME result, so they cannot disagree.

The cumulative line has points at the first edge (0) and every bin's right edge. With several
series each line takes its series' colour; a single series takes ``cum_color`` (the canvas'
``seriesColor(1)``), so the line never hides in the bars' colour.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from matplotlib.lines import Line2D
from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_legend_name import listed

__all__ = ["CUM_LABEL", "draw_extras", "legend_row_pad", "lift_title", "uses_options"]

CUM_LABEL = "Cumulative %"
_OPTION_KEYS = ("fixed", "height", "cumulative")
_ROW_GID = "hist-legend-row"
_ROW_PT = 2.0  # points between the frame, the legend row above it and the title over both


def uses_options(opts: Mapping[str, Any] | None) -> bool:
    """True when the options ask for fixed bins, a height or a cumulative line."""
    o = opts or {}
    return any(o.get(k) for k in _OPTION_KEYS)


def draw_extras(
    ax: Any,
    h: Mapping[str, Any],
    labels: Sequence[str] | None,
    colors: Sequence[str | None] | None,
    opts: Mapping[str, Any] | None,
    line_width: float = 1.5,
) -> None:
    """The fit curve (``h["fit"]``) and the cumulative lines of a ``histogram_options`` result,
    plus the legend when the plot shows one (several series, or a cumulative line). ``line_width``
    is the export style's, as the plain histogram's fit curve takes it."""
    o = opts or {}
    fit = h.get("fit")
    if fit:
        ax.plot(fit["x"], fit["pdf"], color="0.1", linewidth=line_width)
    series = h["series"]
    handles: list[Any] = []
    names: list[str] = []
    if o.get("cumulative"):
        right = ax.twinx()
        edges = np.asarray(h["edges"])
        for i, s in enumerate(series):
            own = o.get("cum_color") if len(series) == 1 else None
            c = own or (colors[i] if colors and i < len(colors) else None)
            (line,) = right.plot(
                edges, s["cumulative"], color=c, linewidth=line_width, marker="o", markersize=3,
                label=CUM_LABEL if len(series) == 1 else "_nolegend_",
            )
            if len(series) == 1:
                handles.append(line)
                names.append(CUM_LABEL)
        if len(series) > 1:  # each line has its series colour: ONE neutral key keeps the row short
            key = Line2D([], [], color="0.35", marker="o", markersize=3, linewidth=line_width)
            handles.append(key)
            names.append(CUM_LABEL)
        right.set_ylim(0, 100)
        right.set_ylabel(CUM_LABEL)
    if (len(series) > 1 or handles) and o.get("legend", True):
        bars, bar_names = listed(ax)
        entries, labels_ = [*bars, *handles], [*bar_names, *names]
        if handles:
            # a cumulative line ends in the upper right corner and no corner is free: one row
            # above the frame, left-aligned with it, no box, in the order the canvas draws
            # (``Stage/statLegendFont.drawLegendRow``)
            lift = ScaledTranslation(0, _ROW_PT / 72, ax.figure.dpi_scale_trans)
            row = ax.legend(
                entries, labels_, loc="lower left", bbox_to_anchor=(0, 1),
                bbox_transform=ax.transAxes + lift, ncol=len(entries), borderaxespad=0,
                frameon=False,
            )
            row.set_gid(_ROW_GID)
        else:
            ax.legend(entries, labels_)


def legend_row_pad(ax: Any) -> float | None:
    """The points a title must rise above the axes to clear the legend row of a cumulative line, or
    None (there is no such row: the title keeps its own place)."""
    row = ax.get_legend()
    if row is None or row.get_gid() != _ROW_GID:
        return None
    size = max(t.get_fontsize() for t in row.get_texts())
    return float(size * (1.25 + 2 * row.borderpad) + 4 * _ROW_PT)


def lift_title(ax: Any) -> None:
    """Put the title above the legend row again once both have their final fonts (the pad
    ``legend_row_pad`` gave it was the one of the row's size at that time)."""
    pad = legend_row_pad(ax)
    t = ax.title
    if pad is not None and t.get_text():
        size, weight, slant = t.get_fontsize(), t.get_fontweight(), t.get_fontstyle()
        ax.set_title(t.get_text(), pad=pad, fontsize=size, fontweight=weight, fontstyle=slant)
