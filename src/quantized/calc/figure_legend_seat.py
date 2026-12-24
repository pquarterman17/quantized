"""Where a legend that stands above its axes ends up, and a row of columns inside them.

From the frame up: the layer's own top-axis texts and factor (and its twins', on the same frame),
then the legend, then the axes titles. Nothing of another panel lifts it. A legend stands above
only if it is no wider than its panel's slot, takes at most 30 % of the slot's height, leaves the
plot 60 % of the height it has with the legend inside (measured after the layout), and if it and
the raised titles stay on the page and on no text or other legend. Else it takes fewer columns,
then smaller text (to 70 %), and then stands inside the frame.

One order on every export: seat (:func:`seat_before_layout`, which runs the figure's own layout
to measure), lay out, draw page letters and labels, and at save only keep what was chosen.

Only the legends this feature draws are moved (``_qz_above``, :func:`mark_above`): "outside top"
and a legend the user placed keep their place. Pure layer: mutates the passed matplotlib figure.
"""

from __future__ import annotations

import warnings
from collections.abc import Callable
from typing import Any

from quantized.calc.figure_legend_row import reflow
from quantized.heavy_import import heavy_imports

__all__ = [
    "fit_columns", "mark_above", "seat_above_legends", "seat_before_layout",
    "seat_row_legend", "span_row",
]

_SCALES = (1.0, 0.9, 0.8, 0.7)
_GAP = 2.0  # pixels kept between the legend and what it stands over or under
_SHARE = 0.3  # of its slot's height, the most a legend above the frame takes (the screen's share)
_FLOOR = 0.6  # of the plot's height with the legend inside, the least it keeps with it above
_WIDE = 0.9  # of its width: a layout that narrows the plot more has no room for this legend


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

    def wide() -> bool:
        return bool(legend.get_window_extent().width > ax.get_window_extent().width)

    for ncol in range(int(legend._ncols) - 1, 0, -1):
        if not wide():
            break
        reflow(legend, size, ncol)
        legend.set_loc(legend._loc)  # the new box stands where the old one did
    for scale in _SCALES[1:]:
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


def _twins(fig: Any, ax: Any) -> list[Any]:
    """``ax`` and the axes that share its frame (a second Y or X axis); for the legend of a
    broken axis, the whole row."""
    row = getattr(ax.get_legend(), "_qz_row", None)
    if row is not None:
        return [a for a in fig.axes if a in row]
    here = ax.get_position(original=True).bounds
    return [
        a for a in fig.axes
        if max(abs(p - q) for p, q in zip(a.get_position(original=True).bounds, here,
                                          strict=True)) < 1e-6
    ]


def _frame(legend: Any, rend: Any) -> tuple[float, float]:
    """Width and height in pixels of the frame the legend belongs to (a broken axis: the row)."""
    row = getattr(legend, "_qz_row", None) or [legend.axes]
    for ax in row:
        ax.apply_aspect()
    boxes = [ax.get_window_extent(rend) for ax in row]
    return max(b.x1 for b in boxes) - min(b.x0 for b in boxes), float(boxes[-1].height)


def span_row(legend: Any, row: list[Any]) -> None:
    """A broken axis: the legend belongs to the whole row, first segment's left to last's right."""
    first, last = (a.get_position() for a in (row[0], row[-1]))
    at = first.x0 + legend._qz_at * (last.x1 - first.x0)
    legend._qz_at = float((at - legend.axes.get_position().x0) / legend.axes.get_position().width)
    legend._qz_row = list(row)
    legend.set_in_layout(False)  # until it is seated: nothing else makes room for it


def seat_row_legend(fig: Any, title: Any, *, placed: bool) -> None:
    """Seat a broken axis' row legend (:func:`span_row`). No layout follows that figure, so the
    row's top is lowered by what stands above it, under the figure title. ``placed``: typed
    margins, which nothing changes."""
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
    for other in _twins(fig, ax):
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
    with heavy_imports("matplotlib.transforms"):
        from matplotlib.transforms import ScaledTranslation
    dpi = ax.figure.dpi
    shift = ScaledTranslation(0.0, rise / dpi, ax.figure.dpi_scale_trans)
    legend.set_bbox_to_anchor((legend._qz_at, 1.02), transform=ax.transAxes + shift)


def _titles(ax: Any) -> list[Any]:
    """The centre, left and right titles that hold a text (an "outside" page letter is one)."""
    return [t for t in (ax.title, ax._left_title, ax._right_title) if t.get_text()]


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
    if not _titles(ax):
        return
    pad = legend.__dict__.setdefault("_qz_title_pad", float(ax.titleOffsetTrans._t[1]) * 72.0)
    over = legend.get_window_extent(rend).y1 + _GAP - ax.get_window_extent(rend).y1
    ax._set_title_offset_trans(pad + max(0.0, over) * 72.0 / ax.figure.dpi)
    ax._update_title_position(rend)  # matplotlib's own lift over a twin's labels, at this pad


def _settled(legend: Any) -> bool:
    """A legend that will not move again: one of another feature, or one already seated."""
    return getattr(legend, "_qz_above", None) is None or getattr(legend, "_qz_seated", False)


def _clear(fig: Any, legend: Any, rend: Any) -> bool:
    """Whether the legend is whole on the page and on no other legend, panel or figure text."""
    ax = legend.axes
    box, page = legend.get_window_extent(rend), fig.bbox
    if box.x0 < -0.5 or box.y0 < -0.5 or box.x1 > page.width + 0.5 or box.y1 > page.height + 0.5:
        return False
    if any(t.get_window_extent(rend).y1 > page.height + 0.5 for t in _titles(ax)):
        return False
    own = _twins(fig, ax)
    rivals = [a.get_legend() for a in fig.axes if a.get_visible()] + list(fig.legends)
    if any(
        g is not None and g is not legend and g.get_visible() and _settled(g)
        and g.get_window_extent(rend).overlaps(box)
        for g in rivals
    ):
        return False
    for other in fig.axes:
        if other in own or not other.get_visible():
            continue
        extras = [a for a in other.get_default_bbox_extra_artists() if a is not other.get_legend()]
        near = other.get_tightbbox(rend, bbox_extra_artists=extras)
        if near is not None and near.overlaps(box):
            return False
    return not any(
        t.get_visible() and t.get_text() and t.get_window_extent(rend).overlaps(box)
        for t in fig.texts
    )


def _inside(legend: Any, rend: Any) -> None:
    """No room above: inside the frame, on the side it was aligned to, in as many columns and as
    small (to 70 %) as it takes to fit the frame."""
    ax = legend.axes
    loc, cols, size = legend._qz_above
    loc = {3: 2, 4: 1, 8: 9}.get(loc, 2)  # lower left/right/center -> upper ones
    legend._qz_inside = True
    legend.set_loc(loc)
    legend.set_bbox_to_anchor((legend._qz_at, 0.98), transform=ax.transAxes)
    pad = legend.__dict__.get("_qz_title_pad")
    if pad is not None:
        ax._set_title_offset_trans(pad)
    n = len(legend.get_texts())
    wide, high = _frame(legend, rend)
    cols = max(1, min(cols, n))
    tries = [*range(cols, 0, -1), *range(cols + 1, n + 1)]
    for scale, ncol in ((k, c) for k in _SCALES for c in tries):
        reflow(legend, size * scale, ncol)
        legend.set_loc(loc)
        box = legend.get_window_extent(rend)
        if box.width <= wide and box.height <= 0.96 * high:
            break
    else:
        reflow(legend, size * _SCALES[-1], cols)
        legend.set_loc(loc)
    if ax.name == "polar":
        _off_polar_labels(legend, rend)


def _off_polar_labels(legend: Any, rend: Any) -> None:
    """The corners of a polar plot's square hold its angle labels, and the circle its radius
    numbers: a legend standing inside takes the first corner, its own side first, where moving
    towards the middle leaves it clear of all of them."""
    ax = legend.axes
    frame = ax.get_window_extent(rend)
    labels = [t.get_window_extent(rend)
              for t in (*ax.get_xticklabels(), *ax.get_yticklabels()) if t.get_text()]
    right = legend._loc == 1
    corners = [(loc, x, y) for loc, x, y in
               ((1, 1.0, 0.98), (4, 1.0, 0.02), (2, 0.0, 0.98), (3, 0.0, 0.02))]
    corners.sort(key=lambda c: ((c[1] > 0.5) != right, c[2] < 0.5))
    first = None
    for loc, x, y in corners:
        legend.set_loc(loc)
        legend.set_bbox_to_anchor((x, y), transform=ax.transAxes)
        for _ in range(3):
            box = legend.get_window_extent(rend)
            hit = next((b for b in labels if b.overlaps(box)), None)
            if hit is None:
                return
            dx = hit.x1 - box.x0 + _GAP if x < 0.5 else hit.x0 - box.x1 - _GAP
            dy = hit.y1 - box.y0 + _GAP if y < 0.5 else hit.y0 - box.y1 - _GAP
            at = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
            dx, dy = (dx, 0.0) if abs(dx) <= abs(dy) else (0.0, dy)
            legend.set_bbox_to_anchor(
                (at.x0 + dx / frame.width, at.y0 + dy / frame.height), transform=ax.transAxes)
        first = first or (legend._loc, legend.get_bbox_to_anchor().transformed(
            ax.transAxes.inverted()))
    if first is not None:  # none is clear: the first corner stands
        legend.set_loc(first[0])
        legend.set_bbox_to_anchor((first[1].x0, first[1].y0), transform=ax.transAxes)


def _stand(fig: Any, legend: Any, rend: Any) -> None:
    """The legend over its own top texts, and the titles over it."""
    ax = legend.axes
    legend._qz_inside = False
    _anchor(ax, legend, 0.0)
    rise = _own_top(fig, ax, rend, legend.get_window_extent(rend))
    _anchor(ax, legend, rise + _GAP if rise else 0.0)
    _title_over(ax, legend, rend)


def _quietly(fig: Any, lay: Callable[[], None] | None) -> None:
    """Run a layout and draw, for a measurement: axis labels only move as they are drawn, and what
    the layout cannot solve is judged here, not warned about."""
    if lay is None:
        return
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", UserWarning)
        lay()
        fig.draw_without_rendering()


class _Turn:
    """One legend's way through its columns and sizes, one candidate at a time."""

    def __init__(self, legend: Any) -> None:
        self.legend = legend
        _, cols, size = legend._qz_above
        cols = max(1, min(cols, len(legend.get_texts())))
        self.left = [(size * k, n) for k in _SCALES for n in range(cols, 0, -1)]

    def next(self, fig: Any, rend: Any, was: _Before | None) -> bool:
        """Stand the legend as the next candidate worth a layout; False when there is none. What
        cannot pass is dropped by arithmetic alone: a layout of a page costs seconds."""
        legend = self.legend
        loc = legend._qz_above[0]
        wide, high = _slot(fig, legend)
        while self.left:
            size, ncol = self.left.pop(0)
            if float(legend._fontsize) != size or legend._ncols != ncol:
                reflow(legend, size, ncol)
            legend.set_loc(loc)  # every candidate: an earlier pass may have left it inside
            _stand(fig, legend, rend)
            box = legend.get_window_extent(rend)
            if box.width > wide or box.height > _SHARE * high:
                continue
            if was is None or was.may_hold(legend, box, rend):
                return True
        return False


class _Before:
    """A legend's frame as it is with every legend inside, and the room beside it in its slot."""

    def __init__(self, legend: Any, rend: Any) -> None:
        self.wide, self.high = _frame(legend, rend)
        ax = legend.axes
        others = [a for a in ax.get_default_bbox_extra_artists() if a is not legend]
        outer = ax.get_tightbbox(rend, bbox_extra_artists=others)
        frame = ax.get_window_extent(rend)
        self.sides = (max(0.0, frame.x0 - outer.x0), max(0.0, outer.x1 - frame.x1))

    def may_hold(self, legend: Any, box: Any, rend: Any) -> bool:
        """Whether a layout could keep the plot's size with this box above it (lenient: the
        layout itself then decides)."""
        frame = legend.axes.get_window_extent(rend)
        if box.y1 - frame.y1 > (1 - _FLOOR + 0.1) * self.high:
            return False
        if getattr(legend, "_qz_row", None) is not None:
            return True
        past = box.width - self.wide
        at = min(1.0, max(0.0, legend._qz_at))  # its left part hangs over the left, by alignment
        spare = (1 - _WIDE) * self.wide
        return bool(past * at <= self.sides[0] + spare and past * (1 - at) <= self.sides[1] + spare)

    def kept(self, legend: Any, rend: Any) -> bool:
        wide, high = _frame(legend, rend)
        least = _WIDE  # a polar circle or an equal aspect: its width follows its height
        if legend.axes.name == "polar" or legend.axes.get_aspect() != "auto":
            least *= min(1.0, high / self.high)
        return high >= _FLOOR * self.high and wide >= least * self.wide


def _rise(legend: Any, rend: Any) -> float:
    return float(legend.get_window_extent(rend).y1 - legend.axes.get_window_extent(rend).y1)


def _choose(
    fig: Any, held: list[Any], lay: Callable[[], None] | None, was: dict[int, _Before]
) -> None:
    """Choose each legend's place, columns and size. All of them stand as their next candidate and
    one layout (``lay``; None: the frames stay where they are) judges them together, so a page of
    panels costs what one plot does. Those that fail take the next; the rest stand."""
    rend = fig.canvas.get_renderer()
    turns = [_Turn(g) for g in held]
    out: list[Any] = []
    for legend in held:
        legend._qz_seated = False
    done: list[Any] = []
    while turns:
        standing = []
        for turn in turns:
            turn.legend.set_in_layout(True)
            if turn.next(fig, rend, was.get(id(turn.legend))):
                standing.append(turn)
            else:
                out.append(turn.legend)
                turn.legend.set_in_layout(False)  # inside the frame: it takes no room from it
                _inside(turn.legend, rend)
                turn.legend._qz_seated = True
        if not standing:
            break
        if lay is not None:
            _quietly(fig, lay)
            before = [_rise(t.legend, rend) for t in standing]
            for turn in standing:  # the end numbers may have moved under it
                _stand(fig, turn.legend, rend)
            moved = zip(before, standing, strict=True)
            if any(abs(y - _rise(t.legend, rend)) > 0.5 for y, t in moved):
                _quietly(fig, lay)
        # a plot that lost its size: the tallest of those just stood are what took it
        short = any(not was[id(g)].kept(g, rend) for g in (*done, *(t.legend for t in standing))
                    if id(g) in was)
        tallest = max(_rise(t.legend, rend) for t in standing)
        turns = []
        for turn in standing:
            legend = turn.legend
            if (short and _rise(legend, rend) >= 0.9 * tallest) or not _clear(fig, legend, rend):
                turns.append(turn)
            else:
                legend._qz_seated = True
                done.append(legend)
    if out:
        _quietly(fig, lay)
    for legend in out:
        _inside(legend, rend)  # again: the layout has moved the frame since
        past = legend.get_window_extent(rend).width - legend.axes.get_window_extent(rend).width
        if past > 0 and getattr(legend, "_qz_row", None) is None:
            fit_columns(legend.axes, legend)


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


def seat_before_layout(fig: Any, lay: Callable[[], None] | None = None) -> None:
    """Seat every marked legend ahead of the layout, which then leaves it room. ``lay`` runs that
    layout, so that what the plot keeps is measured; None where no layout follows."""
    held = _marked(fig)
    if not held:
        return
    for legend in held:
        legend._qz_seated = False
        legend.set_in_layout(False)
    _quietly(fig, lay)  # the plots as they are with every legend inside
    if lay is None:
        fig.draw_without_rendering()
    rend = fig.canvas.get_renderer()
    was = {} if lay is None else {id(g): _Before(g, rend) for g in held}
    _choose(fig, held, lay, was)


def seat_above_legends(
    fig: Any, lay: Callable[[], None] | None = None, *, letters_next: bool = False
) -> None:
    """The look at the finished figure. ``letters_next``: page letters and labels are about to be
    placed against it, so a seat that does not hold is chosen again now and never after. At save
    (the default) a figure with its letters drawn is left as it is."""
    for ax in fig.axes:
        legend = ax.get_legend()
        if legend is not None and getattr(legend, "_qz_above", None) is None:
            if getattr(legend, "_qz_dragged", False):
                _keep_on_page(fig, legend)
    held = [] if getattr(fig, "_qz_lettered", False) else _marked(fig)
    if held:
        fig.draw_without_rendering()
        rend = fig.canvas.get_renderer()
        lost = [g for g in held if not (
            getattr(g, "_qz_seated", False)
            and (getattr(g, "_qz_inside", False) or _clear(fig, g, rend))
        )]
        if lost:
            _choose(fig, lost, lay, {})
    if letters_next:
        fig._qz_lettered = True
