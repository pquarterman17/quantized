"""A legend box that keeps a place: THE settle of every legend but the automatic one.

A box dragged on screen, an imported row of columns inside its frame, a legend with no room above
its frame, and one hung so that it would leave the page all stand by one rule, the screen's
(``frontend/src/lib/legendSettle.ts``):

* its place is a point of the box against the plot frame, ``(x, y, px, py)``: fractions of the frame
  (x right, y DOWN) and which point of the box (``px`` 0 left, 1 right; ``py`` 0 top, 1 bottom);
* it is always whole on the page. A box that stood whole inside the frame stays inside it (a broken
  axis: its panel, else the row), one that stood outside stays outside, and it takes the nearest
  spot that covers no number, title or angle label (:mod:`figure_legend_spot`);
* too tall or too wide for its room, it is laid out in other columns, then its text is made smaller
  (to ``MIN_PT``), and only then may it cover the plot's marks. Not a number, title or label, unless
  the list is too long for the page even at that size;
* one put over the plot by hand may cover the marks, that is the person's choice: it is laid out
  anew only when no spot near it is clear of the texts (:func:`_fit_hand`).

The place is worked out again at every draw, so whatever moves the frame moves the box with it;
:func:`fit_placed` chooses its columns and size. Only a box outside the frame takes room from the
plot. Pure layer: mutates the passed matplotlib legend.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from functools import cache
from typing import Any

from quantized.calc.figure_legend_counts import counts, least_over
from quantized.calc.figure_legend_screen import (
    fits_screen_box,
    grow,
    inner_disc,
    lay_names,
    lay_with_plot,
    turned,
)
from quantized.calc.figure_legend_spot import Box, free_spot
from quantized.calc.figure_legend_texts import axes_texts, disc_boxes, held_texts, page_texts
from quantized.heavy_import import heavy_imports

__all__ = [
    "KEEP", "Place", "by_rule", "fit_placed", "is_placed", "room_for_placed", "seat_by_place",
    "sides",
]

Place = tuple[float, float, float, float]

_GAP_PT = 2.0  # between the box and a text or frame it stands beside
KEEP = 0.45  # of the plot's width and height without it, what a legend beside it leaves at least
_KEEP_ROUND = 0.6  # and a circle that makes room: its numbers keep their size, and run together
_EDGE = 0.005  # frame fractions: a screen pixel or so of rounding
_FAR = 1e7  # pixels: no page edge, while a layout measures
NEAR_PT = 36.0  # how far a box put by hand steps off a text before another layout is tried
_SMALLER_PT = 900.0  # points of way a full step to no text is worth: 10 % smaller for 90 pt
_OTHER_PT = 30.0  # and another column count
_TURNED_PT = 6.0  # and, round a circle, each degree past _SIDE from the side it was put on
_SIDE, _FAR_SIDE = 25.0, 90.0  # past the second it is no place for it at all
_ROOMY_PT = 24.0  # a box moved further than this beside a circle: the plot makes room instead
_WRAPPED_LEAST = 0.8  # of the text size, to match a box whose names wrap on screen
# (text size, the share of the page a box outside the frame may take): the automatic legend's
STEPS = ((1.0, 0.42), (0.9, 0.42), (0.8, 0.45), (0.7, 0.5), (0.6, 0.55), (0.5, 0.55), (0.4, 0.55))


def sides(place: Place) -> tuple[bool, bool, bool, bool]:
    """Which side of the frame the box stands wholly outside: (left, right, below, above). Its far
    edge is then pinned on that side of the frame line, or on it. THE test for "outside"."""
    x, y, px, py = place
    return (
        x <= _EDGE and px == 1,
        x >= 1.0 - _EDGE and px == 0,
        y >= 1.0 - _EDGE and py == 0,
        y <= _EDGE and py == 1,
    )


def _within(place: Place) -> bool:
    """Whether the whole box stood inside the frame: the edge nearest its frame edge is pinned."""
    x, y, _, _ = place
    held = all(-_EDGE <= v <= 1.0 + _EDGE for v in (x, y))
    return held and not any(sides(place))


def _stacked(place: Place) -> bool:
    """Whether the box takes room above or below the plot (outside a corner: beside only)."""
    left, right, below, above = sides(place)
    return (below or above) and not (left or right)


def is_placed(legend: Any) -> bool:
    return getattr(legend, "_qz_place", None) is not None


def by_rule(legend: Any) -> bool:
    """Whether :func:`fit_placed` settles ``legend``: one that keeps a place, or an imported row of
    columns in a corner of its frame."""
    return hasattr(legend, "_qz_spot")


def _bounds(bb: Any) -> Box:
    return float(bb.x0), float(bb.y0), float(bb.x1), float(bb.y1)


@cache
def _placed_class() -> Any:
    with heavy_imports("matplotlib.legend", "matplotlib.transforms"):
        from matplotlib.legend import Legend
        from matplotlib.transforms import Bbox

    class PlacedLegend(Legend):
        _qz_place: Place | None = None
        _qz_notes = False  # a place the app chose: off the plot's notes and page letters as well
        _qz_hand = False  # a place the person chose
        # its size on screen, shares of the frame, when its names wrap in it (lay_names)
        _qz_width: float | None = None
        _qz_height: float | None = None
        _qz_wider = 1.0  # and how much wider it may be here (grow)
        _qz_unit: Any = None  # the frame it is measured by while the plot's size is not settled
        _qz_over = False  # whether it stood on the plot, not beside it
        _qz_roomy = False  # polar: at its place as well, the layout makes the room it needs
        _qz_reach = 0.0  # polar: how far from the centre it stood (figure_legend_screen.facing)
        _qz_paged = False  # the place is a fraction of the page, not of the frame
        _qz_measuring = False
        _qz_covers = 0  # what the last placing had to cover (figure_legend_spot.free_spot)
        # how far, in pixels, it moved the box: from its place brought onto the page, and from it
        _qz_way = (0.0, 0.0)

        def _qz_frame(self, renderer: Any) -> Any:
            """The frame the place is measured against: the axes (a polar plot: the circle's
            square; a broken axis: its last segment, as on screen), a whole row, or the page."""
            if self._qz_paged:
                return self.figure.bbox
            row = getattr(self, "_qz_row", None) or [self.axes]
            for ax in row:
                ax.apply_aspect()
            return Bbox.union([ax.get_window_extent(renderer) for ax in row])

        def _qz_rooms(self, renderer: Any) -> list[Any]:
            """The frames a box inside may stand in: its own, then its whole broken row."""
            own = self._qz_frame(renderer)
            row = self.figure.__dict__.get("_qz_break_row")
            if row and self.axes in row and not self._qz_paged:
                return [own, Bbox.union([ax.get_window_extent(renderer) for ax in row])]
            return [own]

        def _qz_spot(self, width: float, height: float, renderer: Any) -> tuple[float, float, int]:
            place, fig = self._qz_place, self.figure
            assert place is not None
            x, y, px, py = place
            frame = self._qz_frame(renderer)
            want = (
                float(frame.x0 + x * frame.width - px * width),
                float(frame.y1 - y * frame.height - (1.0 - py) * height),
            )
            size, gap = (width, height), _GAP_PT / 72.0 * fig.dpi
            polar = self.axes.name == "polar"
            within = _within(place) and not polar
            if within and not self._qz_paged:
                for room in self._qz_rooms(renderer):
                    if width <= room.width + 0.5 and height <= room.height + 0.5:
                        texts: list[Box] = []
                        if self._qz_notes:
                            texts = held_texts(_own(fig, self.axes), renderer)
                            texts += page_texts(fig, renderer)
                        return free_spot(want, size, _bounds(room), texts, (), gap)
            texts = [b for ax in fig.axes for b in axes_texts(ax, renderer)]
            texts += page_texts(fig, renderer)
            if self._qz_notes and not polar:
                texts += held_texts(_own(fig, self.axes), renderer)
            plots: list[Box] = []
            if polar and (not self._qz_hand or any(sides(place))):
                plots = disc_boxes(frame)
            elif polar:
                plots = inner_disc(frame, self._qz_reach)
            elif any(sides(place)):
                shown = [a for a in fig.axes if a.get_visible()]
                plots = [_bounds(a.get_window_extent(renderer)) for a in shown]
            page = _bounds(fig.bbox)
            if self._qz_measuring and self._qz_roomy:
                page = (-_FAR, -_FAR, _FAR, _FAR)
            elif self._qz_measuring:  # no edge where the layout makes the room
                far = _stacked(place)
                page = (page[0], -_FAR, page[2], _FAR) if far else (-_FAR, page[1], _FAR, page[3])
            left, low, covers = free_spot(
                want, size, page, texts, plots, gap,
                clear=polar and (self._qz_notes or self._qz_reach > 0))
            # larger than the frame it stood in: off the texts, but not where it belongs
            return left, low, max(covers, 1) if within and not self._qz_paged else covers

        def _qz_moved(
            self, x: float, y: float, w: float, h: float, renderer: Any
        ) -> tuple[float, float]:
            """The way to ``(x, y)`` from its place brought onto the page, and from its place."""
            assert self._qz_place is not None
            fx, fy, px, py = self._qz_place
            frame, page = self._qz_frame(renderer), self.figure.bbox
            x0 = float(frame.x0 + fx * frame.width - px * w)
            y0 = float(frame.y1 - fy * frame.height - (1.0 - py) * h)
            x1 = min(max(x0, 0.0), max(0.0, float(page.width) - w))
            y1 = min(max(y0, 0.0), max(0.0, float(page.height) - h))
            return math.hypot(x - x1, y - y1), math.hypot(x - x0, y - y0)

        def get_tightbbox(self, renderer: Any = None) -> Any:
            # For the layout: not held on the page, so the layout makes room for a box outside the
            # frame; along an axis it is not outside on, what overhangs is no reason to shrink.
            if self._qz_place is None:
                return super().get_tightbbox(renderer)
            self._qz_measuring = True
            try:
                box = super().get_tightbbox(renderer)
            finally:
                self._qz_measuring = False
            if box is None:
                return box
            left, right, _, _ = sides(self._qz_place)
            frame = self.axes.get_window_extent(renderer)
            x0, y0, x1, y1 = box.extents
            if self._qz_roomy:
                return box
            if not _stacked(self._qz_place):
                y0, y1 = max(y0, frame.y0), min(y1, frame.y1)
            if not (left or right):
                x0, x1 = max(x0, frame.x0), min(x1, frame.x1)
            return Bbox.from_extents(x0, y0, max(x0, x1), max(y0, y1))

        def _findoffset(
            self, width: float, height: float, xdescent: float, ydescent: float, renderer: Any
        ) -> tuple[float, float]:
            if self._qz_place is None:
                return super()._findoffset(  # type: ignore[misc,no-any-return]
                    width, height, xdescent, ydescent, renderer
                )
            x0, y0, covers = self._qz_spot(width, height, renderer)
            if not self._qz_measuring:
                self._qz_covers = covers
                self._qz_way = self._qz_moved(x0, y0, width, height, renderer)
            return x0 + xdescent, y0 + ydescent

    return PlacedLegend


def _own(fig: Any, ax: Any) -> list[Any]:
    """``ax`` and the axes on the same frame (a second Y or X axis); a broken axis: its row."""
    row = getattr(ax.get_legend(), "_qz_row", None)
    if row is not None:
        return list(row)
    here = ax.get_position(original=True).bounds
    return [
        a for a in fig.axes
        if max(abs(p - q) for p, q in zip(a.get_position(original=True).bounds, here,
                                          strict=True)) < 1e-6
    ]


def seat_by_place(
    legend: Any, place: Place | None, *, notes: bool = False, paged: bool = False,
    hand: bool = False,
) -> None:
    """Make the drawn ``legend`` stand by ``place``, at this and every later draw (None: by its own
    location and anchor again). ``notes``: the app chose the place, so it also keeps off the
    plot's notes and letters. ``paged``: ``place`` is a fraction of the page. ``hand``: the person
    put it there, over the plot's marks too."""
    legend.__class__ = _placed_class()
    legend._qz_place = place
    legend._qz_notes, legend._qz_paged, legend._qz_hand = notes, paged, hand
    legend._qz_roomy = False
    legend._legend_box.set_offset(legend._findoffset)
    # Only a box wholly outside the frame takes room from the plot
    legend.set_in_layout(place is None or (not paged and any(sides(place))))


# ---- columns and size --------------------------------------------------------------------------


def _relay(legend: Any, size: float, ncol: int) -> None:
    """Lay the box out anew at ``size`` points in ``ncol`` columns; it stands by the same rule."""
    if abs(float(legend._fontsize) - size) >= 1e-9 or int(legend._ncols) != ncol:
        with heavy_imports("quantized.calc.figure_legend_row"):  # imports matplotlib at its top
            from quantized.calc.figure_legend_row import reflow
        reflow(legend, size, ncol)
        legend.set_loc(legend._loc)
    lay_names(legend, legend.figure.canvas.get_renderer())


def _room(legend: Any, rend: Any, share: float) -> tuple[float, float]:
    """The width and height the box may have: its frame's (a broken axis: the row's width), or the
    page's; beside or over the plot no more than ``share`` of the page."""
    page, place = legend.figure.bbox, legend._qz_place
    if place is None or (
        _within(place) and legend.axes.name != "polar" and not legend._qz_paged
    ):
        rooms = legend._qz_rooms(rend)
        return max(float(r.width) for r in rooms), float(rooms[0].height)
    wide, high = float(page.width), float(page.height)
    if _stacked(place):
        return wide, high * share
    return (wide * share, high) if any(sides(place)[:2]) else (wide, high)


def _size(bb: Any) -> tuple[float, float]:
    return float(bb.width), float(bb.height)


def _fit_hand(legend: Any, rend: Any, size0: float, cols: int, least: float) -> bool:
    """Fit a box put by hand on the plot or across its edge: as it was asked for wherever it covers
    no text or one short step aside is clear of them, else in the columns and text size with the
    shortest way from its place to a clear spot (the screen's ``lib/legendFit.ts`` ``fitNear``).
    False when no layout has a clear spot."""
    scale_px = legend.figure.dpi / 72.0
    best: tuple[float, float, int] | None = None
    page = (float(legend.figure.bbox.width), float(legend.figure.bbox.height))
    for scale, _ in STEPS:
        size = max(least, min(size0, size0 * scale))
        smaller = _SMALLER_PT * (1.0 - size / size0)
        if best is not None and smaller >= best[0]:
            break  # no way is short enough to pay for smaller text
        _relay(legend, size, cols)
        for ncol in dict.fromkeys((cols, *counts(legend, rend, cols, page))):
            _relay(legend, size, ncol)
            box = _size(legend.get_window_extent(rend))
            nearer = legend._qz_covers == 1 and legend._qz_reach > 0  # than on screen
            if box[0] > page[0] + 0.5 or box[1] > page[1] + 0.5 or legend._qz_covers == 2 or nearer:
                continue
            if (turn := turned(legend, rend)) > _FAR_SIDE:
                continue
            way, whole = (v / scale_px for v in legend._qz_way)
            if ncol == cols and size >= size0 and way <= NEAR_PT:
                return True
            cost = whole + smaller + (0.0 if ncol == cols else _OTHER_PT)
            cost += _TURNED_PT * max(0.0, turn - _SIDE)
            if best is None or cost < best[0]:
                best = (cost, size, ncol)
        if size <= least:
            break
    if best is None:
        return False
    _relay(legend, best[1], best[2])
    legend.get_window_extent(rend)
    return True


def _screen_size(legend: Any, rend: Any, size0: float, cols: int, least: float) -> float:
    """The text size a box starts from: ``size0``, or, for one whose names wrap on screen, the
    largest at which they fit the box it had there. Never under ``_WRAPPED_LEAST`` of ``size0``:
    readable names come before the screen's box, which is then larger here."""
    if legend._qz_width is None:
        return size0
    size = size0
    for scale in (s for s, _ in STEPS if s >= _WRAPPED_LEAST):
        size = max(least, size0 * scale)
        _relay(legend, size, cols)
        if size <= least or fits_screen_box(legend, rend):
            break
    grow(legend, rend)
    return size


def _with_room(legend: Any, lay: Callable[[], None]) -> bool:
    """Whether a box put by hand beside a circle stands at its place, over no text, once the layout
    has made the room it needs there. If not, all is as it was."""
    place = legend._qz_place
    legend._qz_roomy = True
    legend.set_in_layout(True)
    if fit_placed(legend, lay):
        return True
    seat_by_place(legend, place, hand=True)
    legend.__dict__.pop("_qz_fit", None)
    lay()
    return False


def fit_placed(legend: Any, lay: Callable[[], None] | None = None) -> bool:
    """Give a placed ``legend`` its columns and its size: as they were asked for where the box then
    stands in its room and covers nothing, else other columns, else smaller text, else (at
    ``MIN_PT``) on the plot's marks, in the columns that cover no text. ``lay`` runs the figure's
    layout, which leaves room for a box outside the frame: such a box leaves the plot ``KEEP`` of
    the size it has without it, or takes no room. True when it covers nothing."""
    if not legend.get_visible() or not legend.get_texts():
        return True
    with heavy_imports("quantized.calc.figure_title_fit"):
        from quantized.calc.figure_title_fit import MIN_PT
    rend = legend.figure.canvas.get_renderer()
    size0, cols = legend.__dict__.setdefault(
        "_qz_full", (float(legend._fontsize), max(1, int(legend._ncols))))
    outside = legend._qz_roomy or (
        legend._qz_place is not None and any(sides(legend._qz_place)))
    beside = outside and lay is not None

    def covers(changed: bool) -> int:
        """What the box covers as laid out (over the marks as well: a plot under its floor)."""
        if beside and changed and legend._qz_width is not None:
            lay_with_plot(legend, rend, lay)  # type: ignore[arg-type]
        elif beside and changed:
            lay()  # type: ignore[misc]
        legend.get_window_extent(rend)  # places it
        if beside:
            now, was = _size(legend._qz_frame(rend)), legend._qz_plot
            keep = _KEEP_ROUND if legend._qz_roomy else KEEP
            if now[0] < keep * was[0] or now[1] < keep * was[1]:
                return max(1, int(legend._qz_covers))
        return max(int(turned(legend, rend) > _FAR_SIDE), int(legend._qz_covers))

    room = tuple(round(v) for v in _room(legend, rend, STEPS[0][1]))
    fitted = legend.__dict__.get("_qz_fit")
    known = fitted is not None and fitted[0] == room and (not beside or hasattr(legend, "_qz_plot"))
    if fitted is not None and known and covers(False) <= fitted[1]:
        return bool(fitted[1] == 0)  # as it was fitted, in the same room
    size0 = _screen_size(legend, rend, size0, cols, min(MIN_PT, size0))
    if getattr(legend, "_qz_hand", False) and not outside:
        floor, polar = min(MIN_PT, size0), legend.axes.name == "polar" and legend._qz_height
        least = _WRAPPED_LEAST * legend._qz_full[0] if polar or legend._qz_width else floor
        done = _fit_hand(legend, rend, size0, cols, max(floor, least))
        if polar and lay is not None and not legend._qz_roomy and (
            not done or legend._qz_way[1] > _ROOMY_PT * legend.figure.dpi / 72.0
        ):
            if _with_room(legend, lay):
                return True
            done = _fit_hand(legend, rend, size0, cols, max(floor, least))
        if done or (least > floor and _fit_hand(legend, rend, size0, cols, floor)):
            legend._qz_fit = (room, int(legend._qz_covers))
            return bool(legend._qz_covers == 0)
    if beside:  # the plot as it is without it
        legend.set_in_layout(False)
        lay()  # type: ignore[misc]
        legend._qz_plot = _size(legend._qz_frame(rend))
        legend.set_in_layout(True)
    best: tuple[int, float, int] | None = None
    floor = max(MIN_PT, _WRAPPED_LEAST * legend._qz_full[0]) if legend._qz_roomy else MIN_PT
    for scale, share in STEPS:
        size = max(floor, min(size0, size0 * scale))
        _relay(legend, size, cols)
        most = _room(legend, rend, share)
        for ncol in counts(legend, rend, cols, most):
            _relay(legend, size, ncol)
            box = _size(legend.get_window_extent(rend))
            shrinks = legend._qz_roomy and legend._qz_width is not None  # with the plot, in covers
            if not shrinks and (box[0] > most[0] + 0.5 or box[1] > most[1] + 0.5):
                continue
            over = covers(True)
            if over == 0:
                legend._qz_fit = (room, 0)
                return True
            if best is None or over < best[0] or (over == best[0] and size < best[1]):
                best = (over, size, ncol)
        if size <= floor:
            break
    if best is None:
        best = (2, float(legend._fontsize), least_over(legend, rend, _room(legend, rend, 1.0)))
    _relay(legend, best[1], best[2])
    legend.get_window_extent(rend)
    if lay is not None and not outside and legend._qz_place is not None and (
        legend._qz_covers == 2 or (covers(False) > 0 and legend._qz_reach > 0)
    ):  # every spot covers a text (a long list on a small circle): the plot makes room beside it
        _, y, _, py = legend._qz_place
        frame, box = legend._qz_frame(rend), legend.get_window_extent(rend)
        right = box.x0 + box.x1 >= frame.x0 + frame.x1
        seat_by_place(legend, (1.0, y, 0.0, py) if right else (0.0, y, 1.0, py))
        return fit_placed(legend, lay)
    if beside:  # no room beside the plot: over its marks, and the plot keeps its size
        legend.set_in_layout(False)
        lay()  # type: ignore[misc]
        legend._qz_fit = (room, max(1, int(legend._qz_covers)))
    return False


def room_for_placed(fig: Any, legend: Any, x_title: Any) -> bool:
    """For a figure ``tight_layout`` does not lay out (a broken axis): shrink the plot area by what
    a placed legend above, below or right of its frame needs, with the legend fitted to it.
    ``x_title``, the figure's own, stays under the middle of the row. Whether the area changed."""
    if legend is None or not is_placed(legend):
        return False
    _, right, below, above = sides(legend._qz_place)
    stacked = _stacked(legend._qz_place)
    above, below = above and stacked, below and stacked
    if not (right or below or above):
        return False
    pars = fig.subplotpars
    x0, x1, y0, y1 = pars.left, pars.right, pars.bottom, pars.top
    gap, wide, high = 2 * _GAP_PT / 72.0 * fig.dpi, float(fig.bbox.width), float(fig.bbox.height)

    def lay() -> None:
        fig.subplots_adjust(left=x0, right=x1, bottom=y0, top=y1)
        if x_title is not None:
            x_title.set_x((x0 + x1) / 2)
        if not legend.get_in_layout():
            return
        renderer = fig.canvas.get_renderer()
        box = legend.get_tightbbox(renderer)
        frame = legend.axes.get_window_extent(renderer)
        fig.subplots_adjust(  # never turned over: a plot under its floor is given up for later
            top=max(y1 - (box.y1 - frame.y1 + gap) / high, y0 + 0.02) if above else y1,
            bottom=min(y0 + (frame.y0 - box.y0 + gap) / high, y1 - 0.02) if below else y0,
            right=max(x1 - max(0.0, box.x1 - frame.x1 + gap) / wide, x0 + 0.02) if right else x1,
        )
        if x_title is not None:
            x_title.set_x((fig.subplotpars.left + fig.subplotpars.right) / 2)

    fit_placed(legend, lay)
    return bool(legend.get_in_layout())
