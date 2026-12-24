"""A legend that stands ABOVE its axes, where an imported page has it.

On the wire it is a frame anchor (``legend.loc`` ``axes``) whose second number is negative:
``anchor = [align, -columns]``. ``align`` 0, 0.5 or 1 puts the legend's left edge, centre or
right edge on the frame's; ``columns`` are the entries of one line of Origin's legend text, filled
row by row. A frame-anchored legend inside the axes never has a negative second number.

Pure layer: dicts and lists.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["above_columns", "above_kwargs", "row_major"]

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


def above_kwargs(legend: Mapping[str, Any]) -> dict[str, Any]:
    """The ``ax.legend`` placement of a legend for which :func:`above_columns` is not 0."""
    align = min(_LOCS, key=lambda a: abs(a - float(legend["anchor"][0])))
    return {
        "loc": _LOCS[align],
        "bbox_to_anchor": (align, _LIFT),
        "borderaxespad": 0.0,
        "ncols": above_columns(legend),
    }


def row_major(handles: Sequence[Any], columns: int) -> list[Any]:
    """``handles`` reordered so that matplotlib, which fills a legend column by column, reads them
    row by row."""
    return [h for k in range(columns) for h in handles[k::columns]]
