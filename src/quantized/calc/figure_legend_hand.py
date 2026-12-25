"""A legend placed by hand on screen (``legend.loc`` ``hand``) stands there on export.

The screen records the box against the plot frame at the moment of the drag::

    {"loc": "axes", "anchor": [x, y], "pin": [px, py]}

``anchor`` is a point of the box as fractions of the FRAME (x right, y DOWN); ``pin`` says which
point: ``px`` 0 the left edge, 1 the right; ``py`` 0 the top edge, 1 the bottom. The screen pins
the edge NEAREST its frame edge, so a box whose text is wider or narrower here than on screen
grows away from that edge and keeps its distance to it. A pinned point inside the frame means the
whole box was inside, so it is held inside while it fits. A box outside the frame stays outside,
moves past tick labels and axis titles it would cover, and stays on the page.

The frame is the legend's axes: a polar plot's circle square, a broken axis' last segment (the
screen's). On a polar circle a box over an angle label steps sideways, away from the circle, and
its text shrinks when the page has no width for that. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from functools import cache
from typing import Any

from quantized.heavy_import import heavy_imports

__all__ = [
    "HandAnchor",
    "hand_kwargs",
    "make_room",
    "seat_by_hand",
    "shrink_off_labels",
    "usable_legend",
]

_GAP_PT = 2.0  # between a box outside the frame and the labels it steps past
_KEEP = 0.35  # of the plot area, what room made for a legend leaves it at least
_EDGE = 0.005  # frame fractions: a screen pixel or so of rounding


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
    place instead of failing the export."""
    if legend.get("loc") == "axes" and legend.get("pin") is not None:
        legend = {**legend, "loc": "hand"}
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
    return -_EDGE <= v <= 1.0 + _EDGE


def _sides(place: tuple[float, float, int, int]) -> tuple[bool, bool, bool, bool]:
    """Which side of the frame the box stands wholly outside: (left, right, below, above). Its far
    edge is then pinned on that side of the frame line, or on it. THE test for "outside"."""
    x, y, px, py = place
    return (
        x <= _EDGE and px == 1,
        x >= 1.0 - _EDGE and px == 0,
        y >= 1.0 - _EDGE and py == 0,
        y <= _EDGE and py == 1,
    )


def _stacked(place: tuple[float, float, int, int]) -> bool:
    """Whether the box takes room above or below the plot (outside a corner: beside only)."""
    left, right, below, above = _sides(place)
    return (below or above) and not (left or right)


def _clamp(v: float, lo: float, hi: float) -> float:
    return min(max(v, lo), hi)


def _over(box: tuple[float, float, float, float], others: list[Any]) -> list[Any]:
    x0, y0, width, height = box
    return [
        o for o in others
        if x0 < o.x1 and o.x0 < x0 + width and y0 < o.y1 and o.y0 < y0 + height
    ]


def _tick_boxes(labels: list[Any], renderer: Any) -> list[Any]:
    return [t.get_window_extent(renderer) for t in labels if t.get_text().strip()]


@cache
def _hand_class() -> Any:
    with heavy_imports("matplotlib.legend", "matplotlib.transforms"):
        from matplotlib.legend import Legend
        from matplotlib.transforms import Bbox

    class HandLegend(Legend):
        _qz_hand: tuple[float, float, int, int]
        _qz_measuring = False
        _qz_stepping = True  # False: the box where the frame puts it, before any polar step
        _qz_past = False

        def get_tightbbox(self, renderer: Any = None) -> Any:
            # For the layout: not held on the page, so the layout makes room for a box outside the
            # frame; along an axis it is not outside on, what overhangs is no reason to shrink.
            self._qz_measuring = True
            try:
                box = super().get_tightbbox(renderer)
            finally:
                self._qz_measuring = False
            if box is None:
                return box
            left, right, _, _ = _sides(self._qz_hand)
            frame = self.axes.get_window_extent(renderer)
            x0, y0, x1, y1 = box.extents
            if not _stacked(self._qz_hand):
                y0, y1 = max(y0, frame.y0), min(y1, frame.y1)
            if not (left or right):
                x0, x1 = max(x0, frame.x0), min(x1, frame.x1)
            return Bbox.from_extents(x0, y0, max(x0, x1), max(y0, y1))

        def _findoffset(
            self, width: float, height: float, xdescent: float, ydescent: float, renderer: Any
        ) -> tuple[float, float]:
            x, y, px, py = self._qz_hand
            left, right, below, above = _sides(self._qz_hand)
            frame = self.axes.get_window_extent(renderer)
            x0 = frame.x0 + x * frame.width - px * width
            y0 = frame.y1 - y * frame.height - (1 - py) * height
            if not (left or right) and _inside(x) and width <= frame.width:
                x0 = _clamp(x0, frame.x0, frame.x1 - width)
            if not (below or above) and _inside(y) and height <= frame.height:
                y0 = _clamp(y0, frame.y0, frame.y1 - height)
            gap = _GAP_PT / 72.0 * self.figure.dpi
            if left or right or below or above:  # past the tick labels and titles
                for o in _labels(self.figure, renderer):
                    if not _over((x0, y0, width, height), [o]):
                        continue
                    if left:
                        x0 = min(x0, o.x0 - gap - width)
                    elif right:
                        x0 = max(x0, o.x1 + gap)
                    elif below:
                        y0 = min(y0, o.y0 - gap - height)
                    else:
                        y0 = max(y0, o.y1 + gap)
            if self._qz_stepping and self.axes.name == "polar":
                angles = _tick_boxes(self.axes.get_xticklabels(), renderer)
                out = x0 + width / 2 >= (frame.x0 + frame.x1) / 2
                for _ in angles:  # sideways, away from the circle, past each label in the way
                    hit = _over((x0, y0, width, height), angles)
                    if not hit:
                        break
                    past = max(o.x1 for o in hit) if out else min(o.x0 for o in hit) - width
                    x0 = past + gap if out else past - gap
            if not self._qz_measuring:
                page = self.figure.bbox
                x0 = _clamp(x0, 0.0, max(0.0, page.width - width))
                y0 = _clamp(y0, 0.0, max(0.0, page.height - height))
                if self._qz_past:  # the last resort, set by shrink_off_labels
                    y0 = _step_past(self.axes, renderer, (x0, y0, width, height), page, gap)
            return x0 + xdescent, y0 + ydescent

    return HandLegend


def _step_past(ax: Any, renderer: Any, box: Any, page: Any, gap: float) -> float:
    """The bottom of ``box`` stepped up (top half) or down past the angle labels it still
    covers for want of page width to step sideways; unmoved if that would leave the page."""
    y0, height = float(box[1]), float(box[3])
    hit = _over(box, _tick_boxes(ax.get_xticklabels(), renderer))
    if not hit:
        return y0
    frame = ax.get_window_extent(renderer)
    up = y0 + height / 2 >= (frame.y0 + frame.y1) / 2
    past = max(o.y1 for o in hit) + gap if up else min(o.y0 for o in hit) - gap - height
    return float(past) if 0.0 <= past <= page.height - height else y0


def _labels(fig: Any, renderer: Any) -> list[Any]:
    """The boxes of every axis' tick labels and title, and of the plot titles."""
    top = getattr(fig, "_suptitle", None)
    boxes: list[Any] = [top.get_window_extent(renderer)] if top is not None else []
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
    # Only a box wholly outside the frame takes room from the plot
    legend.set_in_layout(any(_sides(place)))


def make_room(fig: Any, legend: Any) -> None:
    """For a figure ``tight_layout`` does not lay out (a broken axis): shrink the plot area by what
    a hand legend above, below or right of its frame needs."""
    if not hasattr(legend, "_qz_hand"):
        return
    _, right, below, above = _sides(legend._qz_hand)
    stacked = _stacked(legend._qz_hand)
    above, below = above and stacked, below and stacked
    if not (right or below or above):
        return
    renderer = fig.canvas.get_renderer()
    box = legend.get_tightbbox(renderer)
    frame = legend.axes.get_window_extent(renderer)
    gap = 2 * _GAP_PT / 72.0 * fig.dpi
    pars, wide, high = fig.subplotpars, float(fig.bbox.width), float(fig.bbox.height)
    keep = _KEEP * min(pars.top - pars.bottom, pars.right - pars.left)
    top, bottom, side = pars.top, pars.bottom, pars.right
    if above:
        top = max(top - (box.y1 - frame.y1 + gap) / high, bottom + keep)
    if below:
        bottom = min(bottom + (frame.y0 - box.y0 + gap) / high, top - keep)
    if right:
        side = max(side - max(0.0, box.x1 - frame.x1 + gap) / wide, pars.left + keep)
    fig.subplots_adjust(top=top, bottom=bottom, right=side)


def shrink_off_labels(fig: Any, legend: Any) -> None:
    """After a polar plot's layout: smaller legend text (to ``MIN_PT``) while the box, stepped
    aside, still covers an angle label, or a radial number it did not cover where the screen's
    place puts it (the page had no width for the step)."""
    if not hasattr(legend, "_qz_hand"):
        return
    with heavy_imports("matplotlib.legend"):  # both import matplotlib at their top
        from quantized.calc.figure_legend_row import reflow
        from quantized.calc.figure_title_fit import MIN_PT
    renderer, ax = fig.canvas.get_renderer(), legend.axes
    ax.apply_aspect()

    def covered(labels: list[Any]) -> set[int]:
        box = legend.get_window_extent(renderer)
        return {
            i for i, t in enumerate(labels)
            if t.get_text().strip() and box.overlaps(t.get_window_extent(renderer))
        }

    angles, radii = ax.get_xticklabels(), ax.get_yticklabels()
    legend._qz_stepping = False
    before = covered(radii)
    legend._qz_stepping = True
    while covered(angles) or covered(radii) - before:
        size = float(legend._fontsize)
        if size <= MIN_PT:  # no smaller: up or down past what is still covered
            legend._qz_past = True
            return
        reflow(legend, max(MIN_PT, size * 0.9), int(legend._ncols))
        legend.set_loc(legend._loc)
