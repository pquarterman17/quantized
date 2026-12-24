"""A legend placed by hand on screen (``legend.loc`` ``hand``) stands there on export.

The screen records the box against the plot frame at the moment of the drag::

    {"loc": "hand", "anchor": [x, y], "pin": [px, py]}

``anchor`` is a point of the box as fractions of the FRAME (x right, y DOWN); ``pin`` says which
point: ``px`` 0 the left edge, 1 the right; ``py`` 0 the top edge, 1 the bottom. The screen pins
the edge NEAREST its frame edge, so a box whose text is wider or narrower here than on screen
grows away from that edge and keeps its distance to it. A pinned point inside the frame means the
whole box was inside, so it is held inside while it fits. A box outside the frame stays outside,
moves past tick labels and axis titles it would cover, and stays on the page.

The frame is the legend's axes (a polar plot's circle square); a broken axis sets
``_qz_frame_axes`` to its segments. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from functools import cache
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = ["HandAnchor", "hand_kwargs", "seat_by_hand", "validate_hand"]

_GAP_PT = 2.0  # between a box outside the frame and the labels it steps past


class HandAnchor(tuple):  # type: ignore[type-arg]
    """``bbox_to_anchor`` of a hand-placed legend: the point, and ``place`` = (x, y, px, py)."""

    place: tuple[float, float, int, int]

    def __new__(cls, x: float, y: float, px: int, py: int) -> HandAnchor:
        self = super().__new__(cls, (x, 1.0 - y))  # matplotlib's y runs up
        self.place = (x, y, px, py)
        return self


def validate_hand(legend: Mapping[str, Any]) -> None:
    """Raise ``ValueError`` on a ``hand`` placement without a usable anchor and pin."""
    anchor, pin = legend.get("anchor"), legend.get("pin")
    if not (
        isinstance(anchor, (list, tuple))
        and len(anchor) == 2
        and all(isinstance(v, (int, float)) and math.isfinite(v) for v in anchor)
    ):
        raise ValueError("a hand-placed legend needs an `anchor` pair")
    if not (isinstance(pin, (list, tuple)) and len(pin) == 2 and all(v in (0, 1) for v in pin)):
        raise ValueError("a hand-placed legend needs a `pin` pair of 0 or 1")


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


def _inside(v: float) -> bool:
    return -1e-6 <= v <= 1.0 + 1e-6


def _clamp(v: float, lo: float, hi: float) -> float:
    return min(max(v, lo), hi)


@cache
def _hand_class() -> Any:
    with heavy_imports("matplotlib.legend"):
        from matplotlib.legend import Legend

    class HandLegend(Legend):
        _qz_hand: tuple[float, float, int, int]
        _qz_frame_axes: list[Any] | None = None
        _qz_measuring = False

        def get_tightbbox(self, renderer: Any = None) -> Any:
            # For the layout: not held on the page, so the layout makes room for what hangs out
            self._qz_measuring = True
            try:
                return super().get_tightbbox(renderer)
            finally:
                self._qz_measuring = False

        def _findoffset(
            self, width: float, height: float, xdescent: float, ydescent: float, renderer: Any
        ) -> tuple[float, float]:
            x, y, px, py = self._qz_hand
            boxes = [a.get_window_extent(renderer) for a in self._qz_frame_axes or [self.axes]]
            left, right = min(b.x0 for b in boxes), max(b.x1 for b in boxes)
            bottom, top = min(b.y0 for b in boxes), max(b.y1 for b in boxes)
            x0 = left + x * (right - left) - px * width
            y0 = top - y * (top - bottom) - (1 - py) * height
            if _inside(x) and width <= right - left:
                x0 = _clamp(x0, left, right - width)
            if _inside(y) and height <= top - bottom:
                y0 = _clamp(y0, bottom, top - height)
            gap = _GAP_PT / 72.0 * self.figure.dpi
            # Wholly outside one side of the frame (its far edge pinned there): past the labels
            sides = (x <= 0 and px == 1, x >= 1 and px == 0, y >= 1 and py == 0, y <= 0 and py == 1)
            if any(sides):
                for o in _labels(self.figure, renderer):
                    if not (
                        x0 < o.x1 and o.x0 < x0 + width and y0 < o.y1 and o.y0 < y0 + height
                    ):
                        continue
                    if sides[0]:
                        x0 = min(x0, o.x0 - gap - width)
                    elif sides[1]:
                        x0 = max(x0, o.x1 + gap)
                    elif sides[2]:
                        y0 = min(y0, o.y0 - gap - height)
                    else:
                        y0 = max(y0, o.y1 + gap)
            if not self._qz_measuring:
                page = self.figure.bbox
                x0 = _clamp(x0, 0.0, max(0.0, page.width - width))
                y0 = _clamp(y0, 0.0, max(0.0, page.height - height))
            return x0 + xdescent, y0 + ydescent

    return HandLegend


def _labels(fig: Any, renderer: Any) -> list[Any]:
    """The boxes of every axis' tick labels and title, and of the plot titles."""
    boxes: list[Any] = []
    for ax in fig.axes:
        if not (ax.get_visible() and ax.axison):
            continue
        for axis in (ax.xaxis, ax.yaxis):
            box = axis.get_tightbbox(renderer) if axis.get_visible() else None
            if box is not None:
                boxes.append(box)
        if ax.get_title():
            boxes.append(ax.title.get_window_extent(renderer))
    return boxes


def seat_by_hand(legend: Any, place: tuple[float, float, int, int]) -> None:
    """Make the drawn ``legend`` place itself by ``place``, at this and every later draw."""
    legend.__class__ = _hand_class()
    legend._qz_hand = place
    legend._legend_box.set_offset(legend._findoffset)
    # A box inside the frame takes no room from the plot, whatever its width here
    if _inside(place[0]) and _inside(place[1]):
        legend.set_in_layout(False)
