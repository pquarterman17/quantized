"""Where a legend that stands above its axes ends up, and the last look at every legend.

From the frame up: the layer's own top-axis texts and factor (and its twins', on the same frame),
then the legend, then the axes titles. Nothing of another panel lifts it. A legend stands above
only if it is no wider than its panel's slot, takes at most 30 % of the slot's height, leaves the
plot 60 % of the height and 90 % of the width it has with the legend inside (measured after the
layout), and if it and the titles it raised pass the one test of ``figure_legend_seat_clear``.
Else it takes fewer columns, then smaller text (to 70 %), and then stands inside the frame.

One order on every export, at a fixed cost. The figure is laid out with every legend inside and
measured (once). Each legend takes the first candidate that arithmetic says the layout can hold:
no wider than the room beside the frame, no taller than the floor allows. One layout judges them
all (once); what fails it stands inside. :func:`settle_legends`, the look at the finished figure,
only checks: a seat that no longer holds goes inside, and the figure's own layout runs after it.
No place is chosen without a layout after it, and nothing here draws the figure: a page that lays
itself out as it is drawn is drawn for each of the two measurements, nothing else is.

Only the legends this feature draws are moved (``_qz_above``, :func:`mark_above`): "outside top"
keeps its place. Pure layer: mutates the passed matplotlib figure.
"""

from __future__ import annotations

import warnings
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

from matplotlib.layout_engine import PlaceHolderLayoutEngine
from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_legend_placed import by_rule, fit_placed, is_placed, seat_by_place
from quantized.calc.figure_legend_row import reflow
from quantized.calc.figure_legend_seat_clear import clear, frame_of, inside, twins
from quantized.calc.figure_legend_spot import free_spot
from quantized.calc.figure_legend_texts import (
    axes_texts,
    held_texts,
    page_texts,
    place_texts,
    titles_of,
)
from quantized.calc.figure_reduction import least_share

__all__ = [
    "lay_with_legends", "mark_above", "seat_before_layout", "seat_row_legend", "settle_legends",
    "span_row", "unmeasured", "unseated_hidden",
]

_SCALES = (1.0, 0.9, 0.8, 0.7)  # of its text size: what a legend tries before it gives a place up
_GAP = 2.0  # pixels kept between the legend and what it stands over or under
_SHARE = 0.3  # of its slot's height, the most a legend above the frame takes (the screen's share)
_FLOOR = 0.6  # of the plot's height with the legend inside, the least it keeps with it above
_WIDE = 0.9  # of its width: a layout that narrows the plot more has no room for this legend
_SPARE = 0.02  # of the plot's height, kept over the floor by the arithmetic: the layout's say


def mark_above(legend: Any) -> None:
    """Remember ``legend`` as drawn, to be seated above its frame."""
    legend._qz_above = (legend._loc, int(legend._ncols), float(legend._fontsize))
    legend._qz_at = float(legend.get_bbox_to_anchor().transformed(
        legend.axes.transAxes.inverted()).x0)


def span_row(legend: Any, row: list[Any]) -> None:
    """A broken axis: the legend belongs to the whole row, first segment's left to last's right."""
    first, last = (a.get_position() for a in (row[0], row[-1]))
    at = first.x0 + legend._qz_at * (last.x1 - first.x0)
    legend._qz_at = float((at - legend.axes.get_position().x0) / legend.axes.get_position().width)
    legend._qz_row = list(row)
    legend.set_in_layout(False)  # until it is seated: nothing else makes room for it


def seat_row_legend(fig: Any, title: Any, *, placed: bool) -> None:
    """Seat a broken axis' row legend (:func:`span_row`), once the row is where it stays. No
    layout follows that figure, so the row's top is lowered by what stands above it, under the
    figure title. ``placed``: typed margins, which nothing changes."""
    held = [g for g in _marked(fig) if getattr(g, "_qz_row", None) is not None]
    if not held:
        return
    legend = held[0]
    row = legend._qz_row
    was = [a.get_position().bounds for a in row]

    def lay() -> None:
        for ax, (x, y, w, h) in zip(row, was, strict=True):
            ax.set_position((x, y, w, h))
        if not legend.get_in_layout():
            return
        rend = fig.canvas.get_renderer()
        limit = title.get_window_extent(rend).y0 if title is not None else fig.bbox.height
        over = legend.get_window_extent(rend).y1 + _GAP - limit
        if over > 0:
            for ax, (x, y, w, h) in zip(row, was, strict=True):
                ax.set_position((x, y, w, max(0.05, h - over / fig.bbox.height)))

    seat_before_layout(fig, None if placed else lay)


def _own_top(fig: Any, ax: Any, rend: Any, under: Any) -> float:
    """Pixels from the frame's top to the top of what its own axes drew above it, where
    ``under`` (the legend's box) stands: a Y axis' end number only counts when it is under it."""
    top = float(ax.get_window_extent(rend).y1)
    most = top
    for other in twins(fig, ax):
        ends = other.yaxis.get_ticklabels(which="both")
        for text in (
            *ends,
            *other.xaxis.get_ticklabels(which="both"),
            other.xaxis.label,
            other.xaxis.get_offset_text(),
            other.yaxis.get_offset_text(),
        ):
            if text.get_visible() and text.get_text():
                box = text.get_window_extent(rend)
                if text in ends and (box.x1 <= under.x0 or box.x0 >= under.x1):
                    continue
                if box.y1 > top + _GAP and box.y0 > top - box.height:  # above the frame
                    most = max(most, float(box.y1))
    return most - top


def _anchor(ax: Any, legend: Any, rise: float, aside: float = 0.0) -> None:
    """Stand the legend ``rise`` pixels above its own anchor height, and ``aside`` to its right."""
    dpi = ax.figure.dpi
    shift = ScaledTranslation(aside / dpi, rise / dpi, ax.figure.dpi_scale_trans)
    legend.set_bbox_to_anchor((legend._qz_at, 1.02), transform=ax.transAxes + shift)


def _off_letters(fig: Any, legend: Any, rend: Any) -> tuple[float, float]:
    """How far right and up the legend moves off a page letter or note that stands above its frame,
    within its own slot: Origin sets the two side by side, our letters are wider than its own."""
    box = legend.get_window_extent(rend)
    texts = [*held_texts(twins(fig, legend.axes), rend), *page_texts(fig, rend)]
    frame = frame_of(legend, rend)
    region = (frame[0], float(box.y0), frame[2], float(fig.bbox.height))
    if box.width > region[2] - region[0]:
        return 0.0, 0.0
    x, y, covers = free_spot(
        (float(box.x0), float(box.y0)), (float(box.width), float(box.height)), region, texts,
        gap=_GAP,
    )
    return (x - float(box.x0), y - float(box.y0)) if covers == 0 else (0.0, 0.0)


def _slot(fig: Any, legend: Any) -> tuple[float, float]:
    """Width and height in pixels of the legend's own panel slot: its grid cell, or its own
    rectangle on a free page; the page for a single plot and for a broken axis' row."""
    ax = legend.axes
    spec = ax.get_subplotspec()
    wide, high = float(fig.bbox.width), float(fig.bbox.height)
    if getattr(legend, "_qz_row", None) is not None:
        return wide, high
    if spec is None:
        rect = ax.get_position(original=True)
        return rect.width * wide, rect.height * high
    grid = spec.get_gridspec()
    return wide * len(spec.colspan) / grid.ncols, high * len(spec.rowspan) / grid.nrows


def _title_over(ax: Any, legend: Any, rend: Any) -> None:
    """The axes titles stand over the legend."""
    if not titles_of(ax):
        return
    pad = legend.__dict__.setdefault("_qz_title_pad", float(ax.titleOffsetTrans._t[1]) * 72.0)
    over = legend.get_window_extent(rend).y1 + _GAP - ax.get_window_extent(rend).y1
    ax._set_title_offset_trans(pad + max(0.0, over) * 72.0 / ax.figure.dpi)
    ax._update_title_position(rend)  # matplotlib's own lift over a twin's labels, at this pad


def _stand(fig: Any, legend: Any, rend: Any) -> list[Any]:
    """The legend over its own top texts, and the titles over it. Returns their boxes, the
    legend's first."""
    ax = legend.axes
    if is_placed(legend):  # an earlier look left it inside
        seat_by_place(legend, None)
    legend._qz_inside = False
    legend.set_loc(legend._qz_above[0])
    _anchor(ax, legend, 0.0)
    rise = _own_top(fig, ax, rend, legend.get_window_extent(rend))
    rise = rise + _GAP if rise else 0.0
    _anchor(ax, legend, rise)
    aside, up = _off_letters(fig, legend, rend)
    if aside or up:
        _anchor(ax, legend, rise + up, aside)
    _title_over(ax, legend, rend)
    return [legend.get_window_extent(rend), *(t.get_window_extent(rend) for t in titles_of(ax))]


def _quietly(fig: Any, lay: Callable[[], None]) -> Any:
    """Run a layout for a measurement, and bring every text to where it then stands. What the
    layout cannot solve is judged here, not warned about. Returns the renderer."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        lay()
        return place_texts(fig)


def _lays_itself(fig: Any) -> bool:
    """A page with a layout engine is laid out again by every draw: the save itself is the layout
    that follows a changed place."""
    engine = fig.get_layout_engine()
    return engine is not None and not isinstance(engine, PlaceHolderLayoutEngine)


class _Before:
    """A legend's plot as it is with every legend inside: its frame, the room beside it that
    its own numbers and titles already take (or its slot leaves free), and the top of what it
    draws. A legend above that stays within the sides moves no side of the frame."""

    def __init__(self, fig: Any, legend: Any, rend: Any) -> None:
        x0, y0, x1, y1 = frame_of(legend, rend)
        self.wide, self.high = x1 - x0, y1 - y0
        group = twins(fig, legend.axes)
        boxes = [b.extents for a in group if (b := a.get_tightbbox(rend)) is not None]
        slots = [
            a.get_position(original=True).transformed(fig.transFigure).extents for a in group
        ]
        frame = (x0, y0, x1, y1)
        self.x0 = float(min(b[0] for b in (frame, *boxes, *slots)))
        self.x1 = float(max(b[2] for b in (frame, *boxes, *slots)))
        self.top = float(max(b[3] for b in (frame, *boxes)))

    def may_hold(self, boxes: list[Any]) -> bool:
        """Whether the layout can keep the plot's floors with these boxes above it, by
        arithmetic: the frame's height gives way to what is added over its present top."""
        if boxes[0].x0 < self.x0 - 0.5 or boxes[0].x1 > self.x1 + 0.5:
            return False
        grow = max(b.y1 for b in boxes) - self.top
        return bool(grow <= (1.0 - _FLOOR - _SPARE) * self.high)

    def kept(self, legend: Any, rend: Any) -> bool:
        """Whether the plot, as laid out now, keeps its floors: measured."""
        x0, y0, x1, y1 = frame_of(legend, rend)
        least = _WIDE  # a polar circle or an equal aspect: its width follows its height
        if legend.axes.name == "polar" or legend.axes.get_aspect() != "auto":
            least *= min(1.0, (y1 - y0) / self.high)
        return y1 - y0 >= _FLOOR * self.high and x1 - x0 >= least * self.wide


def _first(
    fig: Any, legend: Any, rend: Any, was: _Before | None, seen: dict[Any, Any]
) -> bool:
    """Stand the legend as its first candidate that can hold; False when there is none. With a
    layout to follow (``was``) arithmetic picks the one that layout gets to judge; with none the
    frames stay where they are, and the one test decides at once."""
    _, cols, size = legend._qz_above
    cols = max(1, min(cols, len(legend.get_texts())))
    wide, high = _slot(fig, legend)
    least = least_share(fig, size, _SCALES[-1])
    for scale in (s for s in _SCALES if s >= least):
        for ncol in range(cols, 0, -1):
            if float(legend._fontsize) != size * scale or legend._ncols != ncol:
                reflow(legend, size * scale, ncol)
            boxes = _stand(fig, legend, rend)
            if boxes[0].width > wide or boxes[0].height > _SHARE * high:
                continue
            if was.may_hold(boxes) if was is not None else clear(fig, legend, rend, seen):
                return True
    return False


def _rise(legend: Any, rend: Any) -> float:
    return float(legend.get_window_extent(rend).y1 - legend.axes.get_window_extent(rend).y1)


def _choose(
    fig: Any, held: list[Any], lay: Callable[[], None] | None, was: dict[int, _Before]
) -> None:
    """Choose each legend's place, columns and size, and seat it. With a layout (``lay``; None:
    the frames stay where they are) all of them stand as their candidate and that one layout
    judges them together, so a page of panels costs what one plot does."""
    rend = fig.canvas.get_renderer()
    standing: list[Any] = []
    seen: dict[Any, Any] = {}
    for legend in held:
        legend._qz_seated = False
        legend.set_in_layout(True)
        if _first(fig, legend, rend, was.get(id(legend)), seen):
            standing.append(legend)
        else:
            inside(legend)
        legend._qz_seated = lay is None or legend._qz_inside
        for ax in twins(fig, legend.axes):  # its titles have moved: measured anew for the next
            seen.pop(ax, None)
    if lay is None or not standing:
        return
    rend = _quietly(fig, lay)
    before = [_rise(g, rend) for g in standing]
    for legend in standing:  # the end numbers may have moved under it
        _stand(fig, legend, rend)
    # a page that lays itself out does so again with its next draw, and is judged after it once more
    if not _lays_itself(fig) and any(
        abs(y - _rise(g, rend)) > 0.5 for y, g in zip(before, standing, strict=True)
    ):
        rend = _quietly(fig, lay)
    seen = {}
    failed = False
    for legend in standing:
        if was[id(legend)].kept(legend, rend) and clear(fig, legend, rend, seen):
            legend._qz_seated = True
            continue
        inside(legend)
        legend._qz_seated = failed = True
    if failed and not _lays_itself(fig):
        _quietly(fig, lay)  # a place has changed: its layout follows
    for legend in held:
        if legend._qz_inside:  # the frame may have grown back since
            fit_placed(legend)


def _legends(fig: Any) -> list[Any]:
    found = [ax.get_legend() for ax in fig.axes]
    return [g for g in found if g is not None and g.get_visible()]


def _marked(fig: Any) -> list[Any]:
    return [g for g in _legends(fig) if getattr(g, "_qz_above", None) is not None]


@contextmanager
def unseated_hidden(fig: Any) -> Iterator[list[Any]]:
    """The figure with its marked legends not drawn, as a layout sees it with every legend
    inside. Yields them."""
    held = _marked(fig)
    for legend in held:
        legend.set_visible(False)
    try:
        yield held
    finally:
        for legend in held:
            legend.set_visible(True)


@contextmanager
def unmeasured(fig: Any) -> Iterator[None]:
    """The figure as its texts are fitted to the page: without the legends that find their own room
    afterwards (one above its frame, and every one that keeps a place)."""
    held = [g for g in _legends(fig) if g.get_in_layout() and (
        getattr(g, "_qz_above", None) is not None or by_rule(g) or _hangs_off(fig, g) is not None)]
    for legend in held:
        legend.set_in_layout(False)
    try:
        yield
    finally:
        for legend in held:
            legend.set_in_layout(True)


def seat_before_layout(
    fig: Any, lay: Callable[[], None] | None = None, *, laid: bool = False
) -> bool:
    """Seat every marked legend ahead of the layout, which then leaves it room. ``lay`` runs that
    layout, so that what the plot keeps is measured; None where no layout follows. ``laid``: the
    figure has just been laid out without these legends (:func:`unseated_hidden`), which is not
    done again. Returns whether ``lay`` ran: the figure is then laid out as it will be saved, and
    the caller's own layout would only move what was measured."""
    fig._qz_lay = lay  # for the look at the finished figure
    held = _marked(fig)
    if not held:
        return False
    for legend in held:
        legend._qz_seated = False
        legend.set_in_layout(False)
    was: dict[int, _Before] = {}
    if lay is None:
        place_texts(fig)
    else:
        rend = place_texts(fig) if laid else _quietly(fig, lay)  # as with every legend inside
        was = {id(g): _Before(fig, g, rend) for g in held}
    fig._qz_was = was
    _choose(fig, held, lay, was)
    return lay is not None


def lay_with_legends(fig: Any, lay: Callable[[], None], *, follows: bool) -> None:
    """Run a single plot's layout ``lay`` with its legends: a legend above its frame is seated for
    it, a placed one outside the frame gets its room from it, and one inside is fitted to the frame
    it gives. ``follows``: whether ``lay`` moves the frame at all (not under typed margins)."""
    others = [g for g in _legends(fig) if by_rule(g) or _hold_on_page(fig, g)]
    row = any(getattr(g, "_qz_row", None) is not None for g in _legends(fig))  # figure_break's own
    if row or not seat_before_layout(fig, lay if follows else None):
        lay()
    for legend in others:
        fit_placed(legend, lay if follows else None)


def _off_page(fig: Any, legend: Any, rend: Any) -> bool:
    box, page = legend.get_window_extent(rend), fig.bbox
    return bool(box.x0 < 0 or box.y0 < 0 or box.x1 > page.width or box.y1 > page.height)


def _over_others(fig: Any, legend: Any, rend: Any) -> bool:
    """Whether the box runs over the frame of a panel beside its own, or over its own numbers and
    axis titles."""
    box, (x0, y0, x1, y1) = legend.get_window_extent(rend), frame_of(legend, rend)
    for ax in fig.axes:
        f = ax.get_window_extent(rend)
        beside = f.x1 <= x0 or f.x0 >= x1 or f.y1 <= y0 or f.y0 >= y1
        if beside and ax.get_visible() and box.overlaps(f):
            return True
    own = [b for ax in twins(fig, legend.axes) for b in axes_texts(ax, rend)]
    return any(box.x0 < b[2] - 1 and b[0] + 1 < box.x1 and box.y0 < b[3] - 1 and b[1] + 1 < box.y1
               for b in own)


def _hangs_off(fig: Any, legend: Any) -> tuple[float, float] | None:
    """The point (frame fractions, y down) of a legend hung by its top left from a point inside its
    frame (an Origin page's, or one an older release dragged there) that runs off the page, over
    the next panel or over its own numbers. None for every other legend."""
    if legend._bbox_to_anchor is None or legend._loc != 2 or legend.axes.name == "polar":
        return None  # a polar plot stands such a legend beside its circle (figure_polar)
    at = legend.get_bbox_to_anchor().transformed(legend.axes.transAxes.inverted())
    if not all(-1e-6 <= v <= 1.0 + 1e-6 for v in (at.x0, at.y0)):
        return None
    rend = fig.canvas.get_renderer()
    if not _off_page(fig, legend, rend) and not _over_others(fig, legend, rend):
        return None
    return float(at.x0), 1.0 - float(at.y0)


def _hold_on_page(fig: Any, legend: Any) -> bool:
    """A legend that :func:`_hangs_off` the page keeps its place by the rule of every placed legend,
    whole on the page. One that fits is not touched. Whether it was taken."""
    at = _hangs_off(fig, legend)
    if at is not None:
        seat_by_place(legend, (*at, 0.0, 0.0))
    return at is not None


def settle_legends(fig: Any) -> None:
    """The look at the finished figure, of every legend that is not automatic. It only checks: a
    legend above whose seat no longer holds (off the page, on a text, legend or panel, or over a
    plot under its floors) stands inside, and the figure's own layout runs after it. A placed one
    is fitted to the frame and the texts as they now stand. One never seated (a figure with no
    layout of its own) is seated where the frames are."""
    held = _marked(fig)
    others = [g for g in _legends(fig) if g not in held and (by_rule(g) or _hold_on_page(fig, g))]
    if not (held or others):
        return
    rend = place_texts(fig)
    lay = getattr(fig, "_qz_lay", None)
    fresh = [g for g in held if not getattr(g, "_qz_seated", False)]
    if fresh:
        _choose(fig, fresh, None, {})
    was: dict[int, _Before] = getattr(fig, "_qz_was", {})
    seen: dict[Any, Any] = {}
    lost = [
        g for g in held
        if not g._qz_inside and not any(g is f for f in fresh) and not (
            clear(fig, g, rend, seen) and (id(g) not in was or was[id(g)].kept(g, rend))
        )
    ]
    for legend in lost:
        inside(legend)
    if lost and lay is not None and not _lays_itself(fig):
        _quietly(fig, lay)  # a place has changed: its layout follows
    for legend in held:
        if legend._qz_inside:
            fit_placed(legend)
    for legend in others:
        fit_placed(legend, None if _lays_itself(fig) else lay)
