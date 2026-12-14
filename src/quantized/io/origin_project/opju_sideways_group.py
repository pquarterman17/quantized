"""A GROUPED sideways bar layer (Origin's horizontal bar chart of several series), ledger F-895.

Origin draws the plots of one plot group (a head and its members, record byte 6) of an
exchanged-axes layer side by side inside each category, the FIRST plot lowest (X runs up the left
side), the bars touching at Overlap 0 and the cluster ``100 - Gap`` percent of the slot
(``bars_sideways_w35.py``: ``h_group_text`` PNG, gap 20 read 4000 at offset 282 and a cluster of
0.8 slot). It is the upright grouped column chart turned, and the XY text-bar stage already draws
that (``opju_text_bars``), so a grouped turned layer opens there, with these requirements:

* the plots are a group of two or more on ONE sheet X (``grouped_turned``);
* the layer is NOT stacked: byte 104 bit ``0x20`` is ``Stack/Offset`` 1 (``layer_stacked``,
  present only when set; a record read is proved by ``axes_exchanged``). A stacked layer
  (``TEA_ExcelGraphs`` Graph9, the tornado) stacks positives and negatives separately
  (specimen ``h_stack_mixed``); it is drawn by ``stacked_turned`` below, as a signed stack
  (``SeriesStyle.stackSigned``, F-1100), not as a cluster;
* the head's record states a plain cluster: ``barCluster`` was read, i.e. an overlap of 0 (an
  overlap or a negative one spreads or overlaps the bars, which is not drawn);
* the text X proves as the other XY text bars do. A layer that does not prove is left out whole
  (``unproven``): drawn on numeric X these bars would sit at one position, overlapping.
"""

from __future__ import annotations

from typing import Any

__all__ = ["grouped_turned", "stacked_turned", "unproven"]

_KINDS = frozenset({"column", "bar"})


def _group(curves: list[dict[str, Any]]) -> bool:
    roles = [c.get("plotGroup") for c in curves]
    return len(curves) > 1 and roles[0] == "head" and all(r == "member" for r in roles[1:])


def grouped_turned(fig: dict[str, Any], curves: list[dict[str, Any]]) -> bool:
    """``True`` for the grouped sideways layer of the module docstring (before the text X)."""
    if fig.get("axes_exchanged") is not True or fig.get("layer_stacked"):
        return False
    if any(c.get("plotType") not in _KINDS for c in curves) or not _group(curves):
        return False
    if len({(str(c.get("book")), str(c.get("x"))) for c in curves}) != 1:
        return False
    return all(isinstance(c.get("barCluster"), (int, float)) for c in curves)


def stacked_turned(fig: dict[str, Any], curves: list[dict[str, Any]]) -> bool:
    """``True`` for a STACKED sideways layer (``layer_stacked``, ``Stack/Offset`` 1, no 100 % flag
    set) of two or more bar plots of one plot group on ONE sheet X: Origin stacks their positive
    values to the right of zero and their negative ones to the left, each side on its own running
    total (F-896), which the app's signed stack draws. A 100 % flag unread or set stays out."""
    if fig.get("axes_exchanged") is not True or fig.get("layer_stacked") is not True:
        return False
    if fig.get("stack_percent") is not False:
        return False
    if any(c.get("plotType") not in _KINDS or c.get("yErr") for c in curves) or not _group(curves):
        return False
    return len({(str(c.get("book")), str(c.get("x"))) for c in curves}) == 1


def unproven(fig: dict[str, Any]) -> list[int]:
    """Positions of a grouped sideways layer's curves that no stage drew (to be left out)."""
    curves = list(fig.get("curves") or [])
    if fig.get("axes_exchanged") is not True or not _group(curves):
        return []
    if any(c.get("plotType") != "bar" for c in curves):  # a stack drawn as series is not this
        return []
    if fig.get("xy_text_bars") or fig.get("bar_layout"):
        return []
    return list(range(len(curves)))
