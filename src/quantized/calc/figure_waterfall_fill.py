"""Fill under each curve of a waterfall or a stack, the export half of ``lib/waterfallFill.ts``.

Each data line is filled down to the bottom edge of the axes in the axes' own background colour, and
the first curve is drawn in front: curve ``i`` of ``n`` gets ``zorder = 3 + 2 * (n - i)`` and its
fill one below, so line ``0``, fill ``0``, line ``1``, fill ``1`` ... from the top, as the canvas
stacks them. The fill breaks where the curve has a missing value (a NaN or the other blocks of an X
offset) as the canvas' fill does. The grid is drawn ABOVE the artists, as on the canvas, where it is
painted before the curves and the curves are painted behind it. Only data lines take part: the
renderer tags them with their display slot (``figure_legend_order.tag_series_slots``). The request
carries the override only for a plain overlay of line / symbol curves (the client refuses the rest)
and never for a transparent figure. Pure matplotlib calls on the finished axes; call it once the
limits are final.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np

__all__ = ["apply_waterfall_fill"]

_SLOT_ATTR = "_qz_legend_slot"


def apply_waterfall_fill(ax: Any, overrides: Mapping[str, Any] | None) -> None:
    """Fill and reorder ``ax``'s tagged data lines when ``overrides["waterfall_fill"]`` is set."""
    if not overrides or not overrides.get("waterfall_fill"):
        return
    lines = [ln for ln in ax.lines if getattr(ln, _SLOT_ATTR, None) is not None]
    if not lines:
        return
    bottom = ax.get_ylim()[0]  # the visual bottom, also on a reversed axis
    face = ax.get_facecolor()
    n = len(lines)
    for i, ln in enumerate(lines):
        z = 3 + 2 * (n - i)
        ln.set_zorder(z)
        x = np.asarray(ln.get_xdata(), dtype=float)
        y = np.asarray(ln.get_ydata(), dtype=float)
        ok = np.isfinite(x) & np.isfinite(y)
        if ok.sum() > 1:
            ax.fill_between(x, y, bottom, where=ok, color=face, linewidth=0, zorder=z - 1)
    ax.set_axisbelow(False)
