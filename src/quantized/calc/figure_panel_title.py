"""Where a panel's own title goes on a page of panels, and the room it is given (F-1614).

A panel title is the caption of its panel: it stands over the panel's frame, never wider than it,
and nothing else may be under it. Origin's page has that room; ours has less of it (our text keeps
one fixed size whatever the page, ``figure_origin_text``), so the layout makes it. The rule:

1. The title is centred on its frame and wrapped at spaces, at most ``MAX_LINES`` lines, over the
   panel's own top numbers. It moves aside for a page label ("(a)"), a neighbour's numbers or
   the panel's own legend above the frame (as on Origin's page), or stands over one that leaves
   it no room beside. A legend that would still cost the title its place, or part of its text,
   goes inside its frame (:func:`legends_in_the_way`), where it is read as well.
2. Where the free band above the frame is too low, the frame's TOP edge is lowered, never by more
   than ``CAP`` of its height, and every panel of its row with it, so a row stays level. The bottom
   and sides stay. A panel the user placed is never touched, nor is its row.
3. A title that still does not fit is drawn smaller (``SCALES``), then shortened with an ellipsis.
   Titles of one size on Origin's page keep one size: the smallest any of them needs.
4. NO title is drawn where it would lie on another panel: over an inset, or a frame that another
   frame covers from above; or where a shortened line
   would keep fewer than ``MIN_CHARS`` letters.

The screen's twin is ``frontend/src/lib/panelTitles.ts``; ``tests/fixtures/wire/panel_titles.json``
pins the two. Units are CSS px, top-left origin.

Pure layer: numbers in, numbers out.
"""

from __future__ import annotations

from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass, field, replace

__all__ = ["Panel", "PlacedTitle", "legends_in_the_way", "panel_titles"]

CAP = 0.25  # of a frame's height: the most its top edge is lowered
MAX_LINES = 3
LINE_EM = 1.25
GAP_EM = 0.35  # between the last line and what is under it
SCALES = (1.0, 0.9, 0.8, 0.7)
MIN_PX = 8.0
MIN_CHARS = 4
PAD = 2.0  # px kept free over and beside a title
ROW_TOL = 0.03  # of a frame's height: tops this close are one row

Rect = tuple[float, float, float, float]  # left, top, width, height
Measure = Callable[[str, float], float]  # (text, px) -> its width


@dataclass(frozen=True)
class Panel:
    """``out``: the room its own numbers and titles take beside the frame (left, top, right,
    bottom). ``parent``: the panel an inset sits in, else -1. ``held``: placed by the user."""

    rect: Rect
    out: Rect = (0.0, 0.0, 0.0, 0.0)
    title: str = ""
    px: float = 16.0
    parent: int = -1
    held: bool = False
    avoid: tuple[Rect, ...] = field(default=())  # boxes this title keeps clear of
    # the same, from the frame's own corner: they move with it (the panel's legend above it)
    riding: tuple[Rect, ...] = field(default=())


@dataclass(frozen=True)
class PlacedTitle:
    lines: tuple[str, ...]
    px: float
    left: float  # of the widest line; the lines are centred on each other
    top: float
    width: float
    cut: bool  # shortened: the whole text is the tooltip's / the notes'


def _wrap(text: str, room: float, px: float, measure: Measure) -> list[str]:
    out: list[str] = []
    for part in text.split("\n"):
        cur = ""
        for word in part.split():
            trial = f"{cur} {word}" if cur else word
            if cur and measure(trial, px) > room:
                out.append(cur)
                cur = word
            else:
                cur = trial
        if cur:
            out.append(cur)
    return out


def _shorten(line: str, room: float, px: float, measure: Measure) -> str:
    """``line`` ending in an ellipsis, cut until it fits ``room``."""
    n = len(line)
    while n > 0 and measure(line[:n].rstrip() + "…", px) > room:
        n -= 1
    return line[:n].rstrip() + "…"


def _overlap(a0: float, a1: float, b0: float, b1: float) -> bool:
    return min(a1, b1) - max(a0, b0) > 1.0


def _room(
    ps: Sequence[Panel], rects: Sequence[Rect], i: int, top: float
) -> tuple[float, list[Rect]] | None:
    """The free height over panel ``i``'s own top numbers, with the boxes beside the title; None
    where another panel lies there."""
    left, at, width, height = rects[i]
    limit, beside = top, list(ps[i].avoid)
    for j, p in enumerate(ps):
        if j == i:
            continue
        x, y, w, h = rects[j]
        outer = (x - p.out[0], y, w + p.out[0] + p.out[2], h + p.out[3])
        if not _overlap(left, left + width, outer[0], outer[0] + outer[2]):
            continue
        if y >= at - ROW_TOL * height:  # beside or below
            continue
        if not _overlap(left, left + width, x, x + w):
            beside.append(outer)  # only its numbers reach over this frame
        elif y + h <= at + ROW_TOL * height:
            limit = max(limit, y + h + p.out[3])
        else:
            return None
    return at - ps[i].out[1] - limit - PAD, beside


def _riders(p: Panel, at: Rect) -> list[Rect]:
    return [(at[0] + x, at[1] + y, w, h) for x, y, w, h in p.riding]


def _fit(
    p: Panel, rect: Rect, high: float, beside: Sequence[Rect], page_w: float, measure: Measure
) -> PlacedTitle | None:
    """The title in a band ``high`` px high over the frame: beside the boxes in it, else over them,
    else shortened; None when nothing readable fits."""
    aside = _fit_at(p, rect, high, beside, page_w, measure)
    if aside is not None and not aside.cut:
        return aside
    left, at, width, _ = rect
    base = at - p.out[1]
    tops = [
        y
        for x, y, w, h in beside
        if y < base < y + h + MAX_LINES * LINE_EM * p.px and x < left + width and x + w > left
    ]
    up = base - min(tops, default=base)
    over = (
        _fit_at(p, (left, at - up, width, 0.0), high - up, beside, page_w, measure)
        if 0 < up < high
        else None
    )
    return over if over is not None and (aside is None or not over.cut) else aside


def _fit_at(
    p: Panel, rect: Rect, high: float, beside: Sequence[Rect], page_w: float, measure: Measure
) -> PlacedTitle | None:
    """The title right over ``rect``, between the boxes beside it."""
    left, at, width, _ = rect
    base = at - p.out[1]
    lo, hi = max(left, 0.0), min(left + width, page_w)
    mid = left + width / 2
    zone = min(high, MAX_LINES * LINE_EM * p.px)
    for x, y, w, h in beside:
        if y + h <= base - zone or y >= base or x + w <= lo or x >= hi:
            continue
        if x + w / 2 <= mid:
            lo = max(lo, x + w + PAD)
        else:
            hi = min(hi, x - PAD)
    room = hi - lo
    if room <= 0:
        return None

    def placed(lines: list[str], px: float, cut: bool) -> PlacedTitle:
        w = max(measure(t, px) for t in lines)
        x = min(max(mid - w / 2, lo), max(lo, hi - w))
        y = base - GAP_EM * px - len(lines) * LINE_EM * px
        return PlacedTitle(tuple(lines), px, x, y, w, cut)

    px = p.px
    for s in SCALES:
        px = max(MIN_PX, p.px * s)
        lines = _wrap(p.title, room, px, measure)
        tall = (len(lines) * LINE_EM + GAP_EM) * px
        if len(lines) <= MAX_LINES and tall <= high + 1e-6:
            if all(measure(t, px) <= room for t in lines):
                return placed(lines, px, False)
    n = min(MAX_LINES, int((high / px - GAP_EM) / LINE_EM + 1e-6))
    if n < 1:
        return None
    lines = _wrap(p.title, room, px, measure)
    kept: list[str] = []
    for k, t in enumerate(lines[:n]):
        if measure(t, px) > room or (k == n - 1 and len(lines) > n):
            t = _shorten(t, room, px, measure)
            if len(t.rstrip("…")) < MIN_CHARS:
                return None
            kept.append(t)
            break  # the text ends at its ellipsis: nothing goes on under a cut word
        kept.append(t)
    return placed(kept, px, True)


def panel_titles(
    panels: Sequence[Panel],
    top: float,
    page_w: float,
    measure: Measure,
    reserve: bool = True,
    most: Collection[int] = (),
) -> tuple[list[Rect], list[PlacedTitle | None]]:
    """The frames with room made for the titles (``reserve`` False: as given) and each panel's
    placed title. ``top`` is the page's top edge, ``page_w`` its width. The rows of the panels
    ``most`` are lowered all the way (``CAP``)."""
    rects = [p.rect for p in panels]
    if not any(p.title.strip() for p in panels):
        return rects, [None] * len(panels)
    # a box in the panel's own frame is no obstacle: it moves down with the frame's top
    panels = [replace(p, avoid=tuple(b for b in p.avoid if b[1] < p.rect[1])) for p in panels]
    tiled = sorted((i for i, p in enumerate(panels) if p.parent < 0), key=lambda i: rects[i][1])
    rows: list[list[int]] = []
    for i in tiled:
        head = rects[rows[-1][0]] if rows else None
        if head and rects[i][1] - head[1] <= ROW_TOL * min(head[3], rects[i][3]):
            rows[-1].append(i)
        else:
            rows.append([i])
    for row in rows if reserve else []:
        if any(panels[i].held for i in row) or any(
            j not in row
            and _overlap(
                rects[i][0], rects[i][0] + rects[i][2], rects[j][0], rects[j][0] + rects[j][2]
            )
            and _overlap(
                rects[i][1], rects[i][1] + rects[i][3], rects[j][1], rects[j][1] + rects[j][3]
            )
            for i in row
            for j in tiled
        ):
            continue
        lower = 0.0
        for i in row:
            found = _room(panels, rects, i, top) if panels[i].title.strip() else None
            if found is None:
                continue
            free, beside = found
            x, y, w, h = rects[i]
            cap = CAP * h  # the band as it is with the top edge lowered all the way
            down = (x, y + cap, w, h - cap)
            near = beside + _riders(panels[i], down)
            fit = _fit(panels[i], down, free + cap, near, page_w, measure)
            if fit is not None:
                lower = max(lower, y + cap - panels[i].out[1] - fit.top - free)
        cap = CAP * min(rects[i][3] for i in row)
        lower = cap if any(i in most for i in row) else min(lower, cap)
        if lower <= 0:
            continue
        for i in row:
            x, y, w, h = rects[i]
            rects[i] = (x, y + lower, w, h - lower)
            keep = (h - lower) / h
            for k, p in enumerate(panels):  # an inset keeps its place in its parent
                if p.parent == i:
                    a, b, c, d = rects[k]
                    rects[k] = (a, y + lower + (b - y) * keep, c, d * keep)
    out: list[PlacedTitle | None] = []
    rooms: list[tuple[float, list[Rect]] | None] = []
    for i, p in enumerate(panels):
        found = _room(panels, rects, i, top) if p.title.strip() and p.parent < 0 else None
        if found is not None:
            found = (found[0], found[1] + _riders(p, rects[i]))
        rooms.append(found)
        out.append(_fit(p, rects[i], found[0], found[1], page_w, measure) if found else None)
    least: dict[float, float] = {}
    for p, t in zip(panels, out, strict=True):
        if t is not None:
            least[p.px] = min(least.get(p.px, t.px), t.px)
    for i, (p, t, found) in enumerate(zip(panels, out, rooms, strict=True)):
        if t is not None and found is not None and t.px > least[p.px]:
            small = replace(p, px=least[p.px])
            out[i] = _fit(small, rects[i], found[0], found[1], page_w, measure)
    return rects, out


def legends_in_the_way(
    panels: Sequence[Panel],
    titles: Sequence[PlacedTitle | None],
    top: float,
    page_w: float,
    measure: Measure,
) -> list[int]:
    """The panels whose legend above the frame takes their title's place (none left, or only a
    shortened one) where the title alone has one."""
    lost = [
        bool(p.riding) and bool(p.title.strip()) and (t is None or t.cut)
        for p, t in zip(panels, titles, strict=True)
    ]
    if not any(lost):
        return []
    bare = [replace(p, riding=()) for p in panels]
    _, alone = panel_titles(bare, top, page_w, measure, reserve=False)
    return [
        i
        for i, (gone, t, a) in enumerate(zip(lost, titles, alone, strict=True))
        if gone and a is not None and (t is None or not a.cut)
    ]
