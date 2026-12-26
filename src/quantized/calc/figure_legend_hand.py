"""A legend placed by hand on screen, as the export request states it.

The screen records the box against the plot frame at the moment of the drag::

    {"loc": "axes", "point": [x, y], "pin": [px, py], "anchor": [left, top]}

``point`` is a point of the box as fractions of the FRAME (x right, y DOWN); ``pin`` says which
point: ``px`` 0 the left edge, 1 the right; ``py`` 0 the top edge, 1 the bottom. The screen pins
the edge NEAREST its frame edge, so a box whose text is wider or narrower here than on screen
grows away from that edge and keeps its distance to it. ``anchor`` is the box's top left corner,
by which a release that knows neither hangs it; without a ``point`` it is the pinned point. How
such a box is settled on the page is :mod:`quantized.calc.figure_legend_placed`. ``columns`` (the
box's columns on screen) and ``width`` (its width as a share of the frame's, sent when its names
wrap there) say where that settle starts. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

from quantized.calc.figure_legend_above import is_above

__all__ = ["HandAnchor", "hand_kwargs", "screen_layout", "usable_legend"]


class HandAnchor(tuple):  # type: ignore[type-arg]
    """``bbox_to_anchor`` of a hand-placed legend: the point, and ``place`` = (x, y, px, py)."""

    place: tuple[float, float, int, int]

    def __new__(cls, x: float, y: float, px: int, py: int) -> HandAnchor:
        self = super().__new__(cls, (x, 1.0 - y))  # matplotlib's y runs up
        self.place = (x, y, px, py)
        return self


def usable_legend(legend: Mapping[str, Any]) -> Mapping[str, Any]:
    """``legend`` as it is to be drawn. ``axes`` with a ``pin`` is a hand placement (``loc``
    ``hand`` from here on; without a pin it hangs by its top left, as an imported legend does,
    which is also how a release that knows no pin draws it). An unusable one gets the automatic
    place instead of failing the export. One above the frame reads as ``axes`` whatever ``loc`` it
    was sent under (``figure_legend_above``)."""
    if is_above(legend):
        return {**legend, "loc": "axes"}
    if legend.get("loc") == "axes" and legend.get("pin") is not None:
        point = legend.get("point")
        legend = {**legend, "loc": "hand", **({} if point is None else {"anchor": point})}
    if legend.get("loc") != "hand":
        return legend
    anchor, pin = legend.get("anchor"), legend.get("pin")
    if (
        isinstance(anchor, (list, tuple))
        and len(anchor) == 2
        and all(isinstance(v, (int, float)) and math.isfinite(v) for v in anchor)
        and isinstance(pin, (list, tuple))
        and len(pin) == 2
        and all(v in (0, 1) for v in pin)
    ):
        return legend
    return {**legend, "loc": "auto"}


def screen_layout(legend: Mapping[str, Any]) -> tuple[int | None, float | None]:
    """The ``columns`` and ``width`` a ``hand`` legend had on screen; None for one not sent or
    unusable."""
    cols, width = legend.get("columns"), legend.get("width")
    return (
        cols if type(cols) is int and cols >= 1 else None,
        float(width) if isinstance(width, (int, float)) and 0 < width < math.inf else None,
    )


def hand_kwargs(ax: Any, legend: Mapping[str, Any]) -> dict[str, Any]:
    """The ``ax.legend`` placement arguments of a ``hand`` legend override."""
    x, y = (float(v) for v in legend["anchor"])
    px, py = (int(v) for v in legend["pin"])
    return {
        "loc": f"{('upper', 'lower')[py]} {('left', 'right')[px]}",
        "bbox_to_anchor": HandAnchor(x, y, px, py),
        "bbox_transform": ax.transAxes,
        "borderaxespad": 0.0,
    }
