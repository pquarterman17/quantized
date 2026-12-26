"""One plan for a crowded page: all of its text smaller by one factor, never a name or a number
left out while that still helps (:func:`plan_page`).

A page exported small keeps its text at full size, so the numbers and titles between its panels run
out of room. The page is then laid out WIDER and drawn smaller, exactly as a printer reduces a
page: every text, note, legend and line by the one factor, so sizes keep their ratio and a note
keeps its place. In this order, each step only as far as needed:

1. the text scale, down to where the smallest text of the page is ``LEAST_PT`` points;
2. the frames give the gaps between them a little width or height (``figure_page_room``);
3. a smaller scale still, down to numbers of ``LEAST_PT`` points (small notes stop at that size);
4. what the page's own rules then leave out: inner numbers first, a title last.

The scale is worked out from one measured drawing, not searched for. A page on which a reader sees
nothing wrong at full size is returned as it is. One that keeps all of its names and numbers is made
smaller only where that parts so many texts that touch that it is worth its size (``_PRICE``), and
a plan is kept only where less is wrong on it. A page is judged as it will be written, after the
last fits of ``figure_render.settle_figure``. An error in the plan costs the plan, not the page.

Pure layer: no fastapi / pydantic imports.
"""

from __future__ import annotations

import logging
import math
from collections.abc import Callable, Sequence
from dataclasses import replace
from functools import partial
from typing import TYPE_CHECKING, Any

from quantized.calc.figure_layout_canvas import DrawCount, counted_draws
from quantized.calc.figure_page_band_drop import DROP_TICKS, DROP_TITLE
from quantized.calc.figure_page_bands import TITLE_LINE_EM, Frame
from quantized.calc.figure_page_compose import DrawnPage, PageSpec, draw_page, hand_placed
from quantized.calc.figure_page_judge import (
    Faults,
    axis_has_numbers,
    judge_page,
    note_cure,
    text_sizes,
)
from quantized.calc.figure_page_reduce import two_lines
from quantized.calc.figure_page_room import MOST_GIVE, Band, Room, plan_room
from quantized.calc.figure_page_settle import page_bands, page_plan
from quantized.calc.figure_page_shown import shown_on
from quantized.calc.figure_reduction import LEAST_PT

if TYPE_CHECKING:
    from quantized.calc.figure_page import PagePanel

__all__ = ["plan_page"]

_log = logging.getLogger(__name__)
_AIRY = 0.9  # of the scale that just brings a title back on the page: pads do not shrink
_TRIES = 2  # smaller pages drawn, one where the first is no better than the full size
_MOST_DRAWS = 40  # full draws after which no further page is tried, however many panels it has
_NEXT = 0.05  # how much smaller the next try is
_EASY = (0.6, 0.85)  # where step 1 ends, whatever the page's smallest text
_PRICE = 30.0  # score a page has to win back for text made smaller, all names and numbers in place
_WIDEST = 14.0  # inches: the widest page a note proposes
_PX_PER_IN = 96.0
_CUT_PX = 1.0


class _Measured:
    """The page as first built, at full size: its frames, what stands round them, its sizes."""

    def __init__(self, w: float, h: float) -> None:
        self.w, self.h = w, h
        self.bands: list[Band] = []
        self.rects: list[tuple[float, float, float, float]] = []
        self.shared: frozenset[int] = frozenset()  # panels with the X axis of the one below
        self.easy = self.floor = self.cure = 1.0
        self.past = False  # a text may pass the page's right edge
        self.edges = False  # another edge of the page has cut a title
        self.crowded = False

    def take(self, fig: Any, ordered: Sequence[PagePanel]) -> bool:
        """Measure ``fig``; True where the band rule would leave out a number or a title."""
        found = page_bands(fig, ordered, self.w, self.h)
        if found is None:
            return False
        frames, self.rects = found
        axes = fig.qz_page_axes[0]
        self.bands = [_band(f, ax) for f, ax in zip(frames, axes, strict=True)]
        numbers, least = text_sizes(fig)
        self.floor = min(1.0, LEAST_PT / numbers)
        self.easy = max(self.floor, min(max(LEAST_PT / least, _EASY[0]), _EASY[1]))
        plan = page_plan(fig, *found)
        wide = self.w * _PX_PER_IN  # a title right of the last frames is cut there
        self.past = any(
            r[0] + r[2] + b.right > wide + _CUT_PX
            for r, b in zip(self.rects, self.bands, strict=True)
        )
        crowded = False
        if plan is not None:
            # numbers a panel leaves to the panel below, which has the same X axis, are not lost
            self.shared = frozenset(plan.lost)
            crowded = any(
                (drop & DROP_TICKS and axis_has_numbers(axis))
                or (drop & DROP_TITLE and str(axis.label.get_text()).strip())
                for i, (ax, x, y) in enumerate(zip(axes, plan.x_drop, plan.y_drop, strict=True))
                for axis, drop in ((ax.xaxis, 0 if i in self.shared else x), (ax.yaxis, y))
            )
        self.cure = note_cure(fig) if crowded else 1.0
        self.crowded = crowded
        return crowded

    def judge(self, page: DrawnPage) -> Faults:
        shared = {k for k in page.names if k[0] in self.shared and k[2] == "x"}
        self.edges = self.edges or _title_cure(page) < 1.0
        return judge_page(page.fig, {k: v for k, v in page.names.items() if k not in shared})

    def room(self, start: float, give: float = MOST_GIVE) -> Room:
        high = self.h * _PX_PER_IN if self.edges else None
        wide = self.w * _PX_PER_IN
        return plan_room(self.rects, self.bands, self.easy, self.floor, start, wide, high, give)

    def fits_at(self) -> float | None:
        """The least width, in half inches, at which every gap of the page holds its numbers and
        titles in full, its height growing alike; None: not up to ``_WIDEST``."""
        for half in range(int(2.0 * self.w) + 1, int(2.0 * _WIDEST) + 1):
            k = half / 2.0 / self.w
            rects = [(a * k, b * k, c * k, d * k) for a, b, c, d in self.rects]
            if plan_room(
                rects, self.bands, self.easy, self.floor, wide=k * self.w * _PX_PER_IN
            ).fits:
                return half / 2.0
        return None

    def placed(self, ordered: Sequence[PagePanel], room: Room) -> list[PagePanel]:
        """``ordered`` in the frames of ``room``."""
        if not room.give:
            return list(ordered)
        px, py = self.w * _PX_PER_IN, self.h * _PX_PER_IN
        return [
            replace(p, page_rect=(r[0] / px, r[1] / py, r[2] / px, r[3] / py))
            for p, r in zip(ordered, room.rects, strict=True)
        ]


def _band(frame: Frame, ax: Any) -> Band:
    """The bands of one panel for the room model: a title of blanks takes none, and the distances
    from the frame to the numbers and from them to the title are the page's, not the text's."""

    def part(axis: Any, total: float, tick: float) -> tuple[float, float]:
        titled = bool(str(axis.label.get_text()).strip())
        ticks = axis.get_major_ticks()
        pad = float(ticks[0].get_pad() + ticks[0].get_tick_padding()) if ticks else 0.0
        pad += float(axis.labelpad) if titled else 0.0
        size = total if titled else total * tick
        return size, min(pad * _PX_PER_IN / 72.0, size)

    def title(label: Any, length: float) -> tuple[float, float, float]:
        text = " ".join(str(label.get_text()).split())
        if not text or not length:
            return 0.0, 1.0, 0.0
        half = max(len(t) for t in two_lines(text).split("\n")) / len(text)
        return length, half, float(label.get_fontsize()) * TITLE_LINE_EM * _PX_PER_IN / 72.0

    left, left_pad = part(ax.yaxis, frame.out[0], frame.y_tick)
    bottom, bottom_pad = part(ax.xaxis, frame.out[3], frame.x_tick)
    x_title, x_half, x_line = title(ax.xaxis.label, frame.x_title_len)
    y_title, y_half, y_line = title(ax.yaxis.label, frame.y_title_len)
    return Band(
        left=left,
        right=frame.out[2],
        bottom=bottom,
        left_pad=left_pad,
        bottom_pad=bottom_pad,
        x_title=x_title,
        y_title=y_title,
        x_half=x_half,
        y_half=y_half,
        x_line=x_line,
        y_line=y_line,
    )


def _title_cure(page: DrawnPage) -> float:
    """The scale that would bring the titles cut by the page's edge back (1: there are none)."""
    return float(getattr(page.fig, "qz_title_cure", 1.0))


def _worth(faults: Faults) -> bool:
    """Whether parting the texts that touch is worth the smaller text it takes."""
    return faults.cure < 1.0 and faults.score() > _PRICE * (1.0 - faults.cure)


def plan_page(spec: PageSpec, ordered: Sequence[PagePanel], w: float, h: float) -> DrawnPage:
    """The finished free page for ``ordered`` at ``w`` x ``h`` inches (module docstring)."""
    seen = _Measured(w, h)
    placed = hand_placed(spec.scale is not None, ordered)
    try:
        with counted_draws() as spent:
            page = (_placed if placed else _planned)(seen, spec, ordered, w, h, spent)
    except Exception:  # whatever went wrong: the page without its plan is still a page
        _log.exception("the plan for a crowded page failed; the page is drawn without it")
        return draw_page(spec, ordered, w, h)
    if not placed:  # else the way out is to move the panels apart
        page.fits_at = partial(_or_none, seen.fits_at) if seen.rects else None
    return page


def _or_none(ask: Callable[[], float | None]) -> float | None:
    try:
        return ask()
    except Exception:  # a note without its way out, not an export without its page
        _log.exception("the size with room for the whole page could not be worked out")
        return None


def _placed(
    seen: _Measured,
    spec: PageSpec,
    ordered: Sequence[PagePanel],
    w: float,
    h: float,
    spent: DrawCount,
) -> DrawnPage:
    """The page of :func:`hand_placed` panels: as it is at full size, or with smaller text in the
    same frames where that shows more, and all that was there before."""

    def look(fig: Any, od: Sequence[PagePanel]) -> bool:
        seen.take(fig, od)
        return False

    full = draw_page(spec, ordered, w, h, stop=look)
    faults = seen.judge(full)
    if not seen.rects or not (faults.lost or faults.blank or _worth(faults)):
        return full
    before, best = shown_on(full.fig), full

    def hopeless(fig: Any, od: Sequence[PagePanel]) -> bool:  # it would lose what stands now
        wide, high = fig.get_size_inches()
        found = page_bands(fig, od, wide, high)
        plan = page_plan(fig, *found) if found is not None else None
        named = {(i, axis) for i, axis, _ in before.names}
        return plan is not None and any(
            (drop & DROP_TICKS and before.numbers[(i, axis)])
            or (drop & DROP_TITLE and (i, axis) in named)
            for axis, drops in (("x0", plan.x_drop), ("y0", plan.y_drop))
            for i, drop in enumerate(drops)
        )

    score, start = faults.score(), 1.0 - _NEXT
    frames = [replace(p, rect_auto=False) for p in full.ordered]  # where the app has put them
    for _ in range(_TRIES):
        room = seen.room(start, 0.0)
        if room.scale >= 1.0 - _NEXT / 2 or spent.n >= _MOST_DRAWS:
            break
        page = draw_page(spec, frames, w, h, reduce=room.scale, wrap=room.wrap, stop=hopeless)
        if not page.done:
            break
        faults = seen.judge(page)
        price = _PRICE * (1.0 - room.scale) if not seen.crowded else 0.0
        if faults.score() + price < score and shown_on(page.fig).keeps(before):
            best, score = page, faults.score() + price
        start = max(seen.floor, room.scale * faults.cure)
        if start > room.scale - _NEXT / 2 or not (faults.lost or faults.blank or faults.clash):
            break
    return best


def _planned(
    seen: _Measured,
    spec: PageSpec,
    ordered: Sequence[PagePanel],
    w: float,
    h: float,
    spent: DrawCount,
) -> DrawnPage:
    page = draw_page(spec, ordered, w, h, stop=seen.take)
    best: tuple[float, DrawnPage] | None = None
    full = page
    start, short, missing = max(seen.floor, seen.cure), True, math.inf
    if page.done:
        faults = seen.judge(page)
        best = (faults.score(), page)
        short = bool(faults.lost or faults.blank or (faults.off and seen.past))
        if not seen.rects or not (short or _worth(faults)):
            return page
        missing = len(faults.lost) + len(faults.blank)
        plan = getattr(page.fig, "qz_band_plan", None)
        done = plan.scale if plan is not None else 1.0  # its text is this much smaller already
        start = max(seen.floor, faults.cure * (done if faults.cure > done else 1.0))
        if (back := _title_cure(page)) < 1.0:
            start = max(seen.floor, min(start, _AIRY * back))
    tries = _TRIES
    while tries and (best is None or spent.n < _MOST_DRAWS):
        tries -= 1
        room = seen.room(start)
        if best is None and room.scale >= 1.0 and not (room.give or room.wrap):
            room = seen.room(1.0 - _NEXT)  # the page that has just proved too crowded
        if best is not None and room.scale >= 1.0 and not room.give:
            break
        price = 0.0 if short else _PRICE * (1.0 - room.scale)
        if best is not None and price >= best[0]:
            break  # without a single fault it would still not be the better page
        page = draw_page(spec, seen.placed(ordered, room), w, h, reduce=room.scale, wrap=room.wrap)
        known = seen.edges
        faults = seen.judge(page)
        score = faults.score() + price
        if best is None or score < best[0]:
            best = (score, page)
        elif best[1] is full:
            break
        was, missing = missing, len(faults.lost) + len(faults.blank)
        if seen.edges and not known:
            start = room.scale  # first with the frames moved off that edge
            tries += 1
            continue
        if room.scale <= seen.floor + 1e-6:
            break
        # smaller still only for what a smaller scale has been seen to bring back, or can part
        back = _title_cure(page)
        if back < 1.0 and missing:
            start = max(seen.floor, room.scale * back)
            continue
        if not (0 < missing < was or (faults.cure < 1.0 and (short or _worth(faults)))):
            break
        start = max(seen.floor, min(room.scale - _NEXT, room.scale * faults.cure))
        if start > room.scale - _NEXT / 2:
            break  # as good as the same page again
    assert best is not None  # the loop draws at least once when nothing is finished yet
    return best[1]
