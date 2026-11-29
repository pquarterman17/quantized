"""Several stacked-area / horizontal-stacked-bar plots of one ``.opju`` layer.

Origin stacks each plot of these layers on the ones before it (byte 76 214
``StackArea``, 216 ``StackBar``; ``DataPlot::GetPlotType()`` on every
``stacked_area`` and ``stacked_bar`` generated specimen, 2026-11-15). quantized
already draws that: the gallery's *Stacked Area* is ``fill: "under"`` +
``stack: true`` and its *Horizontal Stacked Bar* is ``bars: "horizontal"`` +
``stack: true`` (``lib/plotTypes.ts``, ``lib/uplotStack.ts``: each series sits
on the running total of the stacked series before it, in plot order, on one
shared X). So a layer maps onto those series styles (curve ``plotType``
``"stacked_area"`` / ``"stacked_bar"``, ``lib/originCurveText.ts``) when:

* the page has ONE layer (a stack on a multi-layer page is not proven);
* every plot of the layer is that one kind, there are at least two, and all of
  them plot against one (book, X) with a real X column (the stack adds rows);
* no plot has an error bar (the stack total would hide it);
* the layer's 100 % flag was READ and is off (a 100 % stack normalises, which
  the series style does not draw; an unread flag could be either);
* the axes agree with the kind: a stacked area is upright, a stacked bar is in
  an exchanged-axes layer (Origin's horizontal layout, ``axes_exchanged``).

Anything else keeps the old outcome: left out (``plot_type_not_drawn``).
"""

from __future__ import annotations

from typing import Any

__all__ = ["stacks_as_series"]

_NEEDS_EXCHANGED = {"stacked_area": False, "stacked_bar": True}


def stacks_as_series(
    fig: dict[str, Any], curves: list[dict[str, Any]], kind: str, layers: int
) -> bool:
    """``True`` when every curve of ``fig`` is a ``kind`` stack the series
    style draws (module docstring)."""
    if layers != 1 or len(curves) < 2:
        return False
    if fig.get("axes_exchanged") is not _NEEDS_EXCHANGED[kind]:
        return False
    if fig.get("stack_percent") is not False:
        return False
    if any(c.get("plotType") != kind or c.get("yErr") for c in curves):
        return False
    first = (str(curves[0].get("book")), str(curves[0].get("x")))
    return bool(first[1]) and all((str(c.get("book")), str(c.get("x"))) == first for c in curves)
