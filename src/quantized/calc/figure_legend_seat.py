"""Where a legend that stands above its axes ends up, and a row of columns inside them.

From the frame up: the layer's own top-axis texts and factor (and its twins', on the same frame),
then the legend, then the axes titles. Nothing of another panel lifts it. A legend stands above
only if it is no wider than its panel's slot, takes at most 30 % of the slot's height, leaves the
plot 60 % of the height and 90 % of the width it has with the legend inside (measured after the
layout), and if it and the titles it raised pass the one test of ``figure_legend_seat_clear``. Else it
takes fewer columns, then smaller text (to 70 %), and then stands inside the frame.

One order on every export, at a fixed cost. The figure is laid out with every legend inside and
measured (once). Each legend takes the first candidate that arithmetic says the layout can hold:
no wider than the room beside the frame, no taller than the floor allows. One layout judges them
all (once); what fails it stands inside. :func:`seat_above_legends`, the look at the finished
figure, only checks: a seat that no longer holds goes inside, and the figure's own layout runs
after it. No place is chosen without a layout after it, and nothing here draws the figure: a page
that lays itself out as it is drawn is drawn for each of the two measurements, nothing else is.

Only the legends this feature draws are moved (``_qz_above``, :func:`mark_above`): "outside top"
and a legend the user placed keep their place. Pure layer: mutates the passed matplotlib figure.
"""

from __future__ import annotations

import warnings
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any

from matplotlib.layout_engine import PlaceHolderLayoutEngine
from matplotlib.transforms import ScaledTranslation

from quantized.calc.figure_legend_seat_clear import (
    SCALES,
    clear,
    frame_of,
    inside,
    settle,
    titles,
    twins,
)
from quantized.calc.figure_legend_row import reflow

__all__ = [
    "fit_columns", "mark_above", "seat_above_legends", "seat_before_layout",
    "seat_row_legend", "span_row", "unseated_hidden",
]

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


def fit_columns(ax: Any, legend: Any) -> None:
    """A row of columns inside its axes that runs past their right edge takes fewer columns, then
    smaller text (to 70 %), and is moved left, so it never stands on the numbers beside the plot
    or makes the layout squeeze the plot."""
    size = float(legend._fontsize)
    ax.apply_aspect()  # a circle or an equal aspect: its drawn box, not its slot

    def wide() -> bool:
        return bool(legend.get_window_extent().width > ax.get_window_extent().width)

    for ncol in range(int(legend._ncols) - 1, 0, -1):
        if not wide():
            break
        reflow(legend, size, ncol)
        legend.set_loc(legend._loc)  # the new box stands where the old one did
    for scale in SCALES[1:]:
        if not wide():
            break
        reflow(legend, size * scale, legend._ncols)
        legend.set_loc(legend._loc)
    box, frame = legend.get_window_extent(), ax.get_window_extent()
    past = box.x1 - frame.x1
    if past > 0 and legend._bbox_to_anchor is not None:
        at = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        shift = min(past, max(0.0, box.x0 - frame.x0)) / frame.width
        legend.set_bbox_to_anchor((at.x0 - shift, at.y0), transform=ax.transAxes)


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


def _anchor(ax: Any, legend: Any, rise: float) -> None:
    """Stand the legend ``rise`` pixels above its own anchor height."""
    dpi = ax.figure.dpi
    shift = ScaledTranslation(0.0, rise / dpi, ax.figure.dpi_scale_trans)
    legend.set_bbox_to_anchor((legend._qz_at, 1.02), transform=ax.transAxes + shift)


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
    if not titles(ax):
        return
    pad = legend.__dict__.setdefault("_qz_title_pad", float(ax.titleOffsetTrans._t[1]) * 72.0)
    over = legend.get_window_extent(rend).y1 + _GAP - ax.get_window_extent(rend).y1
    ax._set_title_offset_trans(pad + max(0.0, over) * 72.0 / ax.figure.dpi)
    ax._update_title_position(rend)  # matplotlib's own lift over a twin's labels, at this pad


def _stand(fig: Any, legend: Any, rend: Any) -> list[Any]:
    """The legend over its own top texts, and the titles over it. Returns their boxes, the
    legend's first."""
    ax = legend.axes
    legend._qz_inside = False
    _anchor(ax, legend, 0.0)
    rise = _own_top(fig, ax, rend, legend.get_window_extent(rend))
    _anchor(ax, legend, rise + _GAP if rise else 0.0)
    _title_over(ax, legend, rend)
    return [legend.get_window_extent(rend), *(t.get_window_extent(rend) for t in titles(ax))]


def _quietly(fig: Any, lay: Callable[[], None]) -> Any:
    """Run a layout for a measurement, and bring every text to where it then stands. What the
    layout cannot solve is judged here, not warned about. Returns the renderer."""
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        lay()
        return settle(fig)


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
        frame = frame_of(legend, rend)
        self.wide, self.high = float(frame.width), float(frame.height)
        group = twins(fig, legend.axes)
        boxes = [b for a in group if (b := a.get_tightbbox(rend)) is not None]
        boxes.append(frame)
        slots = [a.get_position(original=True).transformed(fig.transFigure) for a in group]
        self.x0 = float(min(b.x0 for b in (*boxes, *slots)))
        self.x1 = float(max(b.x1 for b in (*boxes, *slots)))
        self.top = float(max(b.y1 for b in boxes))

    def may_hold(self, boxes: list[Any]) -> bool:
        """Whether the layout can keep the plot's floors with these boxes above it, by
        arithmetic: the frame's height gives way to what is added over its present top."""
        if boxes[0].x0 < self.x0 - 0.5 or boxes[0].x1 > self.x1 + 0.5:
            return False
        grow = max(b.y1 for b in boxes) - self.top
        return bool(grow <= (1.0 - _FLOOR - _SPARE) * self.high)

    def kept(self, legend: Any, rend: Any) -> bool:
        """Whether the plot, as laid out now, keeps its floors: measured."""
        frame = frame_of(legend, rend)
        least = _WIDE  # a polar circle or an equal aspect: its width follows its height
        if legend.axes.name == "polar" or legend.axes.get_aspect() != "auto":
            least *= min(1.0, frame.height / self.high)
        return bool(frame.height >= _FLOOR * self.high and frame.width >= least * self.wide)


def _first(
    fig: Any, legend: Any, rend: Any, was: _Before | None, seen: dict[Any, Any]
) -> bool:
    """Stand the legend as its first candidate that can hold; False when there is none. With a
    layout to follow (``was``) arithmetic picks the one that layout gets to judge; with none the
    frames stay where they are, and the one test decides at once."""
    loc, cols, size = legend._qz_above
    cols = max(1, min(cols, len(legend.get_texts())))
    wide, high = _slot(fig, legend)
    for scale in SCALES:
        for ncol in range(cols, 0, -1):
            if float(legend._fontsize) != size * scale or legend._ncols != ncol:
                reflow(legend, size * scale, ncol)
            legend.set_loc(loc)  # every candidate: an earlier pass may have left it inside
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
            inside(legend, rend)
        legend._qz_seated = lay is None or legend._qz_inside
        for ax in twins(fig, legend.axes):  # its titles have moved: measured anew for the next
            seen.pop(ax, None)
    if lay is None or not standing:
        return
    rend = _quietly(fig, lay)
    before = [_rise(g, rend) for g in standing]
    for legend in standing:  # the end numbers may have moved under it
        _stand(fig, legend, rend)
    if any(abs(y - _rise(g, rend)) > 0.5 for y, g in zip(before, standing, strict=True)):
        rend = _quietly(fig, lay)
    seen = {}
    failed = False
    for legend in standing:
        if was[id(legend)].kept(legend, rend) and clear(fig, legend, rend, seen):
            legend._qz_seated = True
            continue
        inside(legend, rend)
        legend._qz_seated = failed = True
    if failed and not _lays_itself(fig):
        rend = _quietly(fig, lay)  # a place has changed: its layout follows
    if failed:
        _fit_inside(held, rend)


def _fit_inside(held: list[Any], rend: Any, *, always: bool = False) -> None:
    """Fit the legends that stand inside to their frames as they now are."""
    for legend in held:
        if getattr(legend, "_qz_inside", False):
            frame = frame_of(legend, rend)
            size = (round(float(frame.width), 1), round(float(frame.height), 1))
            if always or size != getattr(legend, "_qz_fitted", None):
                inside(legend, rend)


def _marked(fig: Any) -> list[Any]:
    found = [ax.get_legend() for ax in fig.axes]
    return [g for g in found if g is not None and getattr(g, "_qz_above", None) is not None
            and g.get_visible()]


def _keep_on_page(fig: Any, legend: Any) -> None:
    """A row-by-row legend the user dragged keeps its columns; where they would leave the page it
    takes fewer, and is moved back onto it."""
    fig.draw_without_rendering()
    rend, page = fig.canvas.get_renderer(), fig.bbox
    for ncol in range(int(legend._ncols) - 1, 0, -1):
        if legend.get_window_extent(rend).width <= page.width:
            break
        reflow(legend, float(legend._fontsize), ncol)
        legend.set_loc(legend._loc)
    box = legend.get_window_extent(rend)
    dx = max(0.0, -box.x0) - max(0.0, box.x1 - page.width)
    dy = max(0.0, -box.y0) - max(0.0, box.y1 - page.height)
    if dx or dy:
        at = legend.get_bbox_to_anchor().transformed(fig.transFigure.inverted())
        legend.set_bbox_to_anchor(
            (at.x0 + dx / page.width, at.y0 + dy / page.height), transform=fig.transFigure
        )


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


def seat_before_layout(
    fig: Any, lay: Callable[[], None] | None = None, *, laid: bool = False
) -> bool:
    """Seat every marked legend ahead of the layout, which then leaves it room. ``lay`` runs that
    layout, so that what the plot keeps is measured; None where no layout follows. ``laid``: the
    figure has just been laid out without these legends (:func:`unseated_hidden`), which is not
    done again. Returns whether ``lay`` ran: the figure is then laid out as it will be saved, and
    the caller's own layout would only move what was measured."""
    held = _marked(fig)
    if not held:
        return False
    for legend in held:
        legend._qz_seated = False
        legend.set_in_layout(False)
    was: dict[int, _Before] = {}
    if lay is None:
        settle(fig)
    else:
        rend = settle(fig) if laid else _quietly(fig, lay)  # as with every legend inside
        was = {id(g): _Before(fig, g, rend) for g in held}
    fig._qz_lay, fig._qz_was = lay, was  # for the look at the finished figure
    _choose(fig, held, lay, was)
    return lay is not None


def seat_above_legends(fig: Any) -> None:
    """The look at the finished figure. It only checks: a legend above whose seat no longer holds
    (off the page, on a text, legend or panel, or over a plot under its floors) stands inside,
    and the figure's own layout runs after it. A legend inside is fitted to its frame as it now
    is, off the notes and letters as they now stand. One never seated (a figure with no layout of
    its own) is seated where the frames are."""
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None and getattr(legend, "_qz_above", None) is None:
            if getattr(legend, "_qz_dragged", False):
                _keep_on_page(fig, legend)
    held = _marked(fig)
    if not held:
        return
    rend = settle(fig)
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
        inside(legend, rend)
    lay = getattr(fig, "_qz_lay", None)
    if lost and lay is not None and not _lays_itself(fig):
        rend = _quietly(fig, lay)  # a place has changed: its layout follows
    _fit_inside(held, rend, always=True)
