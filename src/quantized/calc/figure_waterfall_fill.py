"""Fill under each curve of a waterfall or a stack, the export half of ``lib/waterfallFill.ts``.

Each data line is filled down to the bottom edge of the axes in the axes' own background colour,
and the first curve is drawn in front. Everything lives in ONE band of zorder, ``(1.5, 1.9]``,
which sits above what is drawn behind curves (shaded ranges 0, error bands 1, pictures) and BELOW
what must stay visible over them: the reference lines (2), the grid, the ticks and the spines
(2.5), texts, notes, shapes, the legend and every marker annotation. Curve ``i`` of ``n`` takes
slot ``2i`` (line) and ``2i + 1`` (its fill) of ``2n`` equal steps down from the top, so the order
holds for 500 curves as for 2 (distinct floats). Analysis overlays (a fit, a baseline) are not
curves of the stack: they are drawn above all fills, at 1.95, on their own curves, as the canvas
draws them. The fill breaks where the curve has a missing value, as the canvas' does. The grid is
drawn ABOVE the artists, as on the canvas, where it is painted before the curves and the curves
are painted behind it. Only data lines take part: the renderer tags them with their display slot
(``figure_legend_order.tag_series_slots``). The request carries the override only for a plain
overlay of line / symbol curves (the client refuses the rest) and never for a transparent figure.
Pure matplotlib calls on the finished axes; call it once the limits are final.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np

from quantized.calc.figure_overlay_scale import is_overlay

__all__ = ["apply_waterfall_fill"]

_SLOT_ATTR = "_qz_legend_slot"
_TOP, _SPAN = 1.9, 0.4  # the band: (_TOP - _SPAN, _TOP]
_OVERLAY_Z = 1.95  # a fit or baseline: above every fill, below the reference lines (2)
_SHADE_Z = 1.91  # a shaded range: over the fills, as on the canvas (see below)


def apply_waterfall_fill(ax: Any, overrides: Mapping[str, Any] | None) -> None:
    """Fill and reorder ``ax``'s tagged data lines when ``overrides["waterfall_fill"]`` is set."""
    if not overrides or not overrides.get("waterfall_fill"):
        return
    tagged = [ln for ln in ax.lines if getattr(ln, _SLOT_ATTR, None) is not None]
    lines = [ln for ln in tagged if not is_overlay(ln)]
    if not lines:
        return
    bottom = ax.get_ylim()[0]  # the visual bottom, also on a reversed axis
    face = ax.get_facecolor()
    step = _SPAN / (2 * len(lines) + 1)
    rank = overrides.get("legend_top_rank")  # offsets, when series share one (a measurement)
    groups: dict[float, list[Any]] = {}
    for ln in lines:  # one height: filled after the last of them
        slot = int(getattr(ln, _SLOT_ATTR))
        groups.setdefault(rank[slot] if rank and slot < len(rank) else slot, []).append(ln)
    level = 0
    for members in groups.values():
        for ln in members:
            ln.set_zorder(_TOP - level * step)
            level += 1
        for ln in members:
            x = np.asarray(ln.get_xdata(), dtype=float)
            y = np.asarray(ln.get_ydata(), dtype=float)
            ok = np.isfinite(x) & np.isfinite(y)
            if ok.sum() > 1:
                ax.fill_between(
                    x, y, bottom, where=ok, color=face, linewidth=0, zorder=_TOP - level * step
                )
            level += 1
    over = [ln for ln in tagged if is_overlay(ln)]
    for j, ln in enumerate(over):
        ln.set_zorder(_OVERLAY_Z + 0.04 * j / max(len(over), 1))
    for patch in ax.patches:
        if patch.get_zorder() == 0:  # a region shade (figure_decor._REGION_SHADE_ZORDER)
            patch.set_zorder(_SHADE_Z)
    ax.set_axisbelow(False)
