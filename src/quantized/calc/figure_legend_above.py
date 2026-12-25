"""An imported legend's layout: above its axes, and with its rows read row by row.

The **place** above a frame is an anchor whose second number is negative: ``anchor = [align, -1]``,
``align`` 0, 0.5 or 1 putting the legend's left edge, centre or right edge on the frame's. Its
``loc`` is one every older release draws whole without reading the anchor (``outside top``; on a
polar plot ``auto``), for a report keeps the request it was made with; ``axes`` is read as well.
No other legend has a negative second number.

The **layout** is the legend look's (``text_fonts.legend``): ``columns`` (or ``one_row``), and
``by_row`` for a legend that reads row by row, as Origin's does. matplotlib fills column by
column, so the handles are permuted for the column count in force (:func:`row_major`); whoever
changes that count restores the given order first (:func:`restore_rows`).

Pure layer: matplotlib objects are passed in.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["COMPACT", "above_kwargs", "is_above", "restore_rows", "row_major"]

# Origin sets a row tighter than matplotlib does (ems of the legend's text)
COMPACT = {"columnspacing": 0.8, "handlelength": 1.2, "handletextpad": 0.4}
_LIFT = 1.02  # the anchor's height, axes fraction: ``legend_kwargs``' "outside top"
_WIRE = ("outside top", "auto", "axes")
_LOCS = {0.0: "lower left", 0.5: "lower center", 1.0: "lower right"}


def is_above(legend: Mapping[str, Any] | None) -> bool:
    """Whether a legend override stands above its axes."""
    if not legend or legend.get("loc") not in _WIRE or legend.get("pin") is not None:
        return False  # with a pin it is a place set by hand, not this form
    anchor = legend.get("anchor") or (0, 0)
    return len(anchor) == 2 and float(anchor[1]) <= -1


def above_kwargs(legend: Mapping[str, Any]) -> dict[str, Any]:
    """The ``ax.legend`` placement of a legend for which :func:`is_above` holds."""
    align = min(_LOCS, key=lambda a: abs(a - float(legend["anchor"][0])))
    return {
        "loc": _LOCS[align],
        "bbox_to_anchor": (align, _LIFT),
        "borderaxespad": 0.0,
        **COMPACT,
    }


def row_major(items: Sequence[Any], columns: int) -> list[Any]:
    """``items`` reordered so that matplotlib, which fills a legend column by column, reads them
    row by row."""
    return [h for k in range(columns) for h in items[k::columns]]


def restore_rows(items: Sequence[Any], columns: int) -> list[Any]:
    """The inverse of :func:`row_major`: the given order of ``items`` permuted for ``columns``."""
    out: list[Any] = list(items)
    for item, at in zip(items, row_major(range(len(items)), columns), strict=True):
        out[at] = item
    return out
