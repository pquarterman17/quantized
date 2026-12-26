"""A legend put by hand stands where, and as, the screen had it: what is tried before the rules of
every placed legend (``figure_legend_placed.fit_placed``) take over.

Every name is whole and on the page, over no number or title. For that the box first gives up its
width on screen, then its place, then its text size, down to ``WRAPPED_LEAST`` of it. Beside or over
a circle:

1. Where it stood, or a step aside on the same side of the circle, which keeps its size. A box put
   beside the circle may stand in the free corner next to its place.
2. If there is no such spot, the circle gets smaller: for the box where it stood, or beside it on
   the same side, whichever leaves the larger circle. Never under ``_KEEP`` of its size, nor so far
   that its radius numbers run together. A box that was resized is first given up to a fifth of
   the circle's size to stand where it stood; one that was only moved is not.

Where all that finds nothing the legend is as it was before: its names in one line each, fitted by
the common rules, which give the box other columns and smaller text and put every name on the page
they can. If its text is then smaller than ``WRAPPED_LEAST`` too, the box on screen is tried once
more in text no smaller than that; a circle gives way for it only if it covers a number or title.

A box is measured by arithmetic (``figure_legend_lines``) before anything is laid out.

Pure layer: mutates the passed matplotlib legend.
"""

from __future__ import annotations

from collections.abc import Callable
from math import hypot
from typing import Any

from quantized.calc.figure_legend_lines import lines_of
from quantized.calc.figure_legend_placed import (
    FAR_SIDE,
    KEEP,
    SIDE,
    STEPS,
    WRAPPED_LEAST,
    Place,
    fit_hand,
    relay,
    seat_by_place,
    sides,
    size_of,
)
from quantized.calc.figure_legend_screen import choose, lay_with_plot, target, turned
from quantized.calc.figure_ring_fit import run_together
from quantized.heavy_import import heavy_imports

__all__ = ["settle"]

_KEEP = 0.6  # of a circle's size: its numbers keep theirs, and run together on a smaller one
_KEEP_MOST = 0.8  # and what it keeps where the box would else only stand aside
_ASIDE_PT = 24.0  # by more than this
_WHOLE = 0.97  # and of the size it has without the legend: not smaller at all
_FOR_TEXT = 0.95  # and what it keeps of what smaller text would leave it, for text of full size
_PARTS = [k / 20 for k in range(20, 8, -1)]  # of a plot's size: what is tried by arithmetic
_SCREEN = ("_qz_try", "_qz_box", "_qz_reach", "_qz_side")  # what a legend knows of the screen
_TRIES = 2  # column counts laid out at one place
_LAYOUTS = 6  # and layouts of the whole figure for one legend: each costs as much as a small export


def settle(legend: Any, lay: Callable[[], None] | None, common: Callable[[], bool]) -> bool:
    """Fit ``legend`` as it was on screen, or else by the ``common`` rules of a placed legend: True
    when it covers nothing. ``lay`` runs the figure's layout."""
    with heavy_imports("quantized.calc.figure_title_fit"):
        from quantized.calc.figure_title_fit import MIN_PT
    rend = legend.figure.canvas.get_renderer()
    if _still_fits(legend, rend):
        return bool(legend._qz_covers == 0)
    full, cols = legend.__dict__.setdefault(
        "_qz_full", (float(legend._fontsize), max(1, int(legend._ncols))))
    asked = legend.__dict__.setdefault("_qz_asked", legend._qz_place)
    floor = min(MIN_PT, full)
    least = max(floor, WRAPPED_LEAST * full)
    sizes = list(dict.fromkeys(max(least, full * s) for s, _ in STEPS if s >= WRAPPED_LEAST))
    small = sorted({max(floor, full * s) for s, _ in STEPS} - set(sizes), reverse=True)
    screen = {name: getattr(legend, name) for name in _SCREEN}
    legend._qz_left = _LAYOUTS
    if not _fit(legend, rend, sizes, cols, lay, asked):
        _let_go(legend, lay)
        done, now = common(), float(legend._fontsize)
        small = [s for s in small if now <= s < sizes[-1]]
        if not small:
            return done
        back = _keep(legend, lay)
        keep = _KEEP if legend._qz_covers == 2 else _WHOLE
        legend.__dict__.update(screen, _qz_laid=legend.get_in_layout(), _qz_left=_LAYOUTS)
        if not any(
            _fit(legend, rend, [size], cols, lay, asked, keep) and legend._qz_covers == 0
            for size in small
        ):
            back()
            return done
    legend._qz_settled = size_of(legend._qz_frame(rend)), int(legend._qz_covers)
    legend._qz_gave = bool(legend.__dict__.get("_qz_laid"))
    return bool(legend._qz_covers == 0)


def _keep(legend: Any, lay: Callable[[], None] | None) -> Callable[[], None]:
    """Remember how ``legend`` stands by the common rules; the result puts it back so."""
    was = {k: v for k, v in legend.__dict__.items() if k.startswith("_qz_")}
    size, cols, stacked = float(legend._fontsize), int(legend._ncols), legend.get_in_layout()

    def back() -> None:
        _let_go(legend, None)
        laid = legend.__dict__.pop("_qz_laid", False)
        relay(legend, size, cols)
        legend.__dict__.update(was)
        legend.set_in_layout(stacked)
        if lay is not None and (laid or stacked):
            lay()
        legend.get_window_extent(legend.figure.canvas.get_renderer())  # places it

    return back


def _fit(
    legend: Any, rend: Any, sizes: list[float], cols: int, lay: Callable[[], None] | None,
    asked: Place, keep: float = _KEEP,
) -> bool:
    """Whether ``legend`` now stands as it did on screen, in a text size of ``sizes``."""
    if legend._qz_box is not None:
        sizes = sizes[sizes.index(choose(legend, rend, sizes, cols)):]
    if any(sides(asked)):
        beside = [(asked, False)]
        if _clear_corner(legend, rend, sizes[0], cols, lay, asked):
            return True
        return lay is not None and _with_room(legend, rend, sizes, cols, lay, beside, keep)
    polar = legend.axes.name == "polar"
    lines, wide = lines_of(legend, rend), _wrap_width(legend, rend)
    room = legend.figure.bbox if polar or not legend._qz_over else legend._qz_frame(rend)
    may = any(_on_page(lines.box(sizes[-1], n, wide), room) for n in _counts(legend, cols))
    if may and (legend._qz_place != asked or legend.get_in_layout()):
        _back(legend, asked, lay)
    done = may and fit_hand(legend, rend, sizes[0], cols, sizes[-1])
    if lay is None or not polar:
        return done
    if not done:
        return _with_room(legend, rend, sizes, cols, lay, _places(legend, asked), keep)
    far = legend._qz_way[1] > _ASIDE_PT * legend.figure.dpi / 72.0
    if far and legend._qz_box is not None and not _with_room(
        # it has a spot, but not the box it was given: the circle gives a little way first
        legend, rend, sizes, cols, lay, [(asked, True)], max(keep, _KEEP_MOST)
    ):
        _back(legend, asked, lay)
        return fit_hand(legend, rend, sizes[0], cols, sizes[-1])
    return True


def _clear_corner(
    legend: Any, rend: Any, size: float, cols: int, lay: Callable[[], None] | None, asked: Place,
) -> bool:
    """Whether a box put left or right of a circle has a clear spot near its place with the circle
    and the text as large as they were: a corner of the circle's square is free, a plot's is not."""
    if legend.axes.name != "polar" or not any(sides(asked)[:2]):
        return False
    _back(legend, asked, lay)
    if legend.get_in_layout():
        legend.set_in_layout(False)
        if lay is not None:
            lay()
    return bool(
        fit_hand(legend, rend, size, cols, size)
        and legend._qz_covers == 0
        and turned(legend, rend) <= SIDE
        and _off_circle(legend.get_window_extent(rend), legend._qz_frame(rend))
    )


def _off_circle(box: Any, frame: Any) -> bool:
    """Whether ``box`` leaves the circle in ``frame`` whole."""
    cx, cy = (frame.x0 + frame.x1) / 2.0, (frame.y0 + frame.y1) / 2.0
    dx, dy = max(box.x0 - cx, cx - box.x1, 0.0), max(box.y0 - cy, cy - box.y1, 0.0)
    return bool(hypot(dx, dy) >= frame.width / 2.0)


def _back(legend: Any, place: Place, lay: Callable[[], None] | None) -> None:
    """Stand by ``place`` again, with no room made."""
    seat_by_place(legend, place, hand=True)
    if lay is not None and legend.__dict__.pop("_qz_laid", False):
        lay()


def _still_fits(legend: Any, rend: Any) -> bool:
    """Whether ``legend`` was settled in a frame of this size and covers no more now."""
    was = legend.__dict__.get("_qz_settled")
    if was is None:
        return False
    legend.get_window_extent(rend)  # places it
    (wide, high), covers = was
    now = legend._qz_frame(rend)
    same = abs(now.width - wide) < 1.5 and abs(now.height - high) < 1.5
    return bool(same and legend._qz_covers <= covers)


def _let_go(legend: Any, lay: Callable[[], None] | None) -> None:
    """Make ``legend`` one of the ordinary placed ones: its names in one line, its size and columns
    as they were asked for, no room made."""
    with heavy_imports("quantized.calc.figure_legend_row"):  # imports matplotlib at its top
        from quantized.calc.figure_legend_row import reflow
    if legend._qz_box is not None:
        lines_of(legend, legend.figure.canvas.get_renderer()).unwrap()
    legend.__dict__.update(zip(_SCREEN, (False, None, 0.0, None), strict=True))
    reflow(legend, *legend._qz_full)
    legend.set_loc(legend._loc)
    for name in ("_qz_fit", "_qz_plot"):
        legend.__dict__.pop(name, None)
    _back(legend, legend._qz_hung, lay)


def _wrap_width(legend: Any, rend: Any) -> float:
    """How wide the names' box may be here, in pixels: endless for names that did not wrap."""
    if legend._qz_box is None:
        return float("inf")
    wide, _, most = target(legend, rend)
    return min(wide * legend._qz_wider, most)


def _on_page(box: tuple[float, float], page: Any) -> bool:
    return bool(box[0] <= 1.02 * page.width and box[1] <= 1.02 * page.height)


def _counts(legend: Any, cols: int) -> list[int]:
    """The column counts to try: the one on screen, then fewer, then more."""
    n = max(1, len(legend.get_texts()))
    rows = {-(-n // c): c for c in range(n, 0, -1)}  # of those with the same rows, the fewest
    return list(dict.fromkeys([*range(min(cols, n), 0, -1), *sorted(rows.values())]))


def _places(legend: Any, asked: Place) -> list[tuple[Place, bool]]:
    """Where the layout may make room for a box round a circle: where it stood (True), unless that
    was on the marks, and beside the circle on its side."""
    at: list[tuple[Place, bool]] = [(asked, True)] if legend._qz_reach else []
    if legend._qz_side is not None and abs(abs(legend._qz_side) - 90.0) > 90.0 - FAR_SIDE:
        right, (_, y, _, py) = abs(legend._qz_side) < 90.0, asked
        y = min(max(y, 0.0), 1.0)
        at.append(((1.0, y, 0.0, py) if right else (0.0, y, 1.0, py), False))
    return at


def _with_room(
    legend: Any, rend: Any, sizes: list[float], cols: int, lay: Callable[[], None],
    places: list[tuple[Place, bool]], keep: float = _KEEP,
) -> bool:
    """Lay the figure out with room for ``legend`` at one of ``places``, the one that leaves the
    larger plot: in the first columns with a clear spot, in the smallest text of ``sizes``, or in
    larger text if that costs the plot little (``_FOR_TEXT``). It keeps ``keep`` of its size."""
    if legend.get_in_layout():
        legend.set_in_layout(False)
        lay()
    plot, clash = size_of(legend._qz_frame(rend)), _run_together(legend, rend)
    polar, page = legend.axes.name == "polar", legend.figure.bbox
    keep, free = keep if polar else max(keep, KEEP), _free(legend, rend)
    lines, wide = lines_of(legend, rend), _wrap_width(legend, rend)
    whole = legend._qz_frame(rend)

    def share(size: float, ncol: int, place: Place, roomy: bool) -> float:
        """By arithmetic: how much of its size the plot keeps at most beside the box (0: too
        little). A box whose size is a share of the plot's gets narrower, and higher, with it."""
        left, right, _, _ = sides(place)
        for part in _PARTS:
            if part < keep:
                break
            w, h = lines.box(size, ncol, wide * part)
            beside = w <= free[0] - part * plot[0]
            over = h <= free[1] - part * plot[1]
            there = beside or over if roomy else beside if left or right else over
            if there and _on_page((w, h), page):
                return part
        return 0.0

    def clean(size: float, ncol: int, part: float) -> bool:
        if legend._qz_left <= 0:
            return False
        legend._qz_left -= 1
        legend._qz_unit = whole.from_bounds(0, 0, part * plot[0], part * plot[1])
        relay(legend, size, ncol)
        lay_with_plot(legend, rend, lay, keep * plot[0])
        box, now = size_of(legend.get_window_extent(rend)), size_of(legend._qz_frame(rend))
        return bool(
            legend._qz_covers == 0
            and box[0] <= page.width + 0.5 and box[1] <= page.height + 0.5
            and now[0] >= keep * plot[0] and now[1] >= keep * plot[1]
            and (not polar or _run_together(legend, rend) <= clash)
            and turned(legend, rend) <= FAR_SIDE
        )

    def seat(place: Place, roomy: bool) -> None:
        seat_by_place(legend, place, hand=True)
        legend._qz_roomy, legend._qz_laid = roomy, True
        legend.set_in_layout(True)

    def first(place: Place, roomy: bool) -> tuple[float, float, int] | None:
        """The plot's width, the text size and the columns it stands well in."""
        fit = [(share(sizes[-1], n, place, roomy), n) for n in _counts(legend, cols)]
        fit = sorted((f for f in fit if f[0]), key=lambda f: -f[0])
        for part, ncol in fit[:_TRIES]:
            larger = [s for s in sizes[:-1] if share(s, ncol, place, roomy) >= _FOR_TEXT * part]
            for size in (*larger[:1], sizes[-1]):
                if clean(size, ncol, part):
                    now = size_of(legend._qz_frame(rend))[0]
                    if size == sizes[-1] or now >= _FOR_TEXT * part * plot[0]:
                        return now, size, ncol
        return None

    best: tuple[tuple[float, float, int], Place, bool] | None = None
    for place, roomy in places:
        seat(place, roomy)
        got = first(place, roomy)
        if got is not None and got[0] >= _WHOLE * plot[0]:
            return True
        if got is not None and (best is None or got[0] > best[0][0] + 1.0):
            best = got, place, roomy
    if best is None or best[1:] == places[-1]:
        return best is not None  # it stands there
    seat(*best[1:])
    legend._qz_left += 1
    return clean(*best[0][1:], best[0][0] / plot[0])


def _free(legend: Any, rend: Any) -> tuple[float, float]:
    """The width and height of the page a plot and a box beside it, or above or below it, may take
    together: all but the numbers on the plot's other side."""
    ax, frame, page = legend.axes, legend._qz_frame(rend), legend.figure.bbox
    others = [a for a in ax.get_default_bbox_extra_artists() if a is not legend]
    box = ax.get_tightbbox(rend, bbox_extra_artists=others) or frame
    return (
        float(page.width - min(frame.x0 - box.x0, box.x1 - frame.x1)),
        float(page.height - min(frame.y0 - box.y0, box.y1 - frame.y1)),
    )


def _run_together(legend: Any, rend: Any) -> int:
    """How many of the circle's radius numbers run into another one (the outermost, which stands
    inside its ring, is looked after by ``figure_ring_fit``)."""
    if legend.axes.name != "polar":
        return 0
    boxes = [t.get_window_extent(rend) for t in legend.axes.get_yticklabels()
             if t.get_visible() and t.get_text()]
    return sum(run_together(a, b) for i, a in enumerate(boxes) for b in boxes[i + 1:])
