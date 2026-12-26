"""The room a crowded page has for its text, and the one scale and frame cut that make it fit.

Numbers and axis titles stand in the gaps between the frames. :func:`plan_room` answers, from one
measured drawing: at which scale of ALL the page's text does every gap hold its numbers and titles
in full? If that scale would be too small to read, the frames beside a crowded gap give it a little
of their width or height, at most :data:`MOST_GIVE`: frames of one size give alike and frames that
started in one line stay in one line. Panels that touch or overlap (a stack, an inset, a layer)
move and shrink as one block, and no frame leaves the place it had: it only gets smaller there.

Lengths are CSS px of the page, top-left origin. Pure layer: plain numbers, no matplotlib.
"""

from __future__ import annotations

import math
from collections.abc import Iterator, Sequence
from dataclasses import dataclass, replace

__all__ = ["MOST_GIVE", "Band", "Room", "plan_room", "text_scale"]

MOST_GIVE = 0.15  # of a frame's width or height
_GIVE_STEP = 0.01
_STEP = 0.05
_AIR = 1.5  # px kept free in every gap
_TOUCH = 3.0  # frames nearer than this belong together
_SAME = 0.03  # sizes within this share are one size
_LINE_PX = 3.0  # frames that start within this start in one line

Rect = tuple[float, float, float, float]  # left, top, width, height


@dataclass(frozen=True)
class Band:
    """What one panel prints outside its frame at full size: how far its text reaches to the left,
    right and bottom, how much of that does not shrink with the text (``*_pad``: distances that
    belong to the page), and how long its axis titles are along their axes. ``*_half``: the share
    of that length left on two lines (1 = the title has no place to break), ``*_line``: what the
    second line takes."""

    left: float = 0.0
    right: float = 0.0
    bottom: float = 0.0
    left_pad: float = 0.0
    bottom_pad: float = 0.0
    x_title: float = 0.0
    y_title: float = 0.0
    x_half: float = 1.0
    y_half: float = 1.0
    x_line: float = 0.0
    y_line: float = 0.0


@dataclass(frozen=True)
class Room:
    """``scale`` for all text, and the frames (``rects``) that go with it."""

    scale: float
    rects: tuple[Rect, ...]
    give: float  # the largest share of a side any frame gave (0 = every frame as it was)
    fits: bool
    wrap: frozenset[tuple[int, str]] = frozenset()  # titles on two lines: (panel, "x" or "y")


def _span(a0: float, a1: float, b0: float, b1: float) -> float:
    return min(a1, b1) - max(a0, b0)


def _blocks(rects: Sequence[Rect]) -> list[list[int]]:
    """The panels in groups of frames that touch, overlap or nest."""
    group = list(range(len(rects)))

    def root(i: int) -> int:
        while group[i] != i:
            i = group[i]
        return i

    for i, a in enumerate(rects):
        for j in range(i):
            b = rects[j]
            across = _span(a[0], a[0] + a[2], b[0], b[0] + b[2])
            down = _span(a[1], a[1] + a[3], b[1], b[1] + b[3])
            if across > -_TOUCH and down > -_TOUCH and max(across, down) > _TOUCH:
                group[root(i)] = root(j)
    out: dict[int, list[int]] = {}
    for i in range(len(rects)):
        out.setdefault(root(i), []).append(i)
    return list(out.values())


def _hull(rects: Sequence[Rect]) -> Rect:
    left, top = min(r[0] for r in rects), min(r[1] for r in rects)
    right, bottom = max(r[0] + r[2] for r in rects), max(r[1] + r[3] for r in rects)
    return left, top, right - left, bottom - top


@dataclass(frozen=True)
class _Gap:
    """A gap between two blocks: ``first`` stands left of (above) ``second``."""

    first: int
    second: int
    size: float
    band: float  # the text that stands in it, at full size
    pad: float  # what stands in it at any size

    def need(self, s: float) -> float:
        return self.band * s + self.pad + _AIR


def _gaps(
    rects: Sequence[Rect], bands: Sequence[Band], blocks: Sequence[Sequence[int]], x: bool
) -> list[_Gap]:
    """Every gap between two panels side by side (``x``) or one above the other."""
    of = {i: k for k, b in enumerate(blocks) for i in b}
    at, along, cross, high = (0, 2, 1, 3) if x else (1, 3, 0, 2)
    out: list[_Gap] = []
    for i, a in enumerate(rects):
        near = [
            (b[at] - a[at] - a[along], j)
            for j, b in enumerate(rects)
            if of[j] != of[i]
            and b[at] >= a[at] + a[along] - 1.0
            and _span(a[cross], a[cross] + a[high], b[cross], b[cross] + b[high])
            > 0.25 * min(a[high], b[high])
        ]
        least = min(near)[0] if near else 0.0
        for size, j in near:
            if size > least + 0.5 * min(a[along], rects[j][along]):
                continue  # a panel further on: another one stands between
            m, n = bands[i], bands[j]
            pad = n.left_pad if x else m.bottom_pad
            band = (m.right + n.left if x else m.bottom) - pad
            if band > 0:
                out.append(_Gap(of[i], of[j], size, band, pad))
    return out


@dataclass(frozen=True)
class _Page:
    """The page's size. With ``high`` its left and bottom edges count too, else the right one."""

    wide: float = math.inf
    high: float | None = None


def _edge(
    rects: Sequence[Rect],
    bands: Sequence[Band],
    blocks: Sequence[Sequence[int]],
    page: _Page,
    x: bool,
) -> list[_Gap]:
    """The strips beside (``x``) or under the frames whose text would pass the page's edge, as gaps
    between them and two more blocks: one at the far edge, one at the near edge."""
    far, near = len(blocks), len(blocks) + 1
    out: list[_Gap] = []
    for k, members in enumerate(blocks):
        for i in members:
            (left, top, width, height), b = rects[i], bands[i]
            if x and b.right > 0 and left + width + b.right > page.wide:
                out.append(_Gap(k, far, page.wide - left - width, b.right, 0.0))
            if page.high is None:
                continue
            if x and b.left > b.left_pad and b.left > left > 0:
                out.append(_Gap(near, k, left, b.left - b.left_pad, b.left_pad))
            under = page.high - top - height
            if not x and b.bottom > b.bottom_pad and b.bottom > under > 0:
                out.append(_Gap(k, far, under, b.bottom - b.bottom_pad, b.bottom_pad))
    return out


def _holds(outer: Rect, inner: Rect) -> bool:
    """Whether ``inner`` is an inset of ``outer``: inside it, and clearly smaller."""
    return (
        outer[0] - _TOUCH <= inner[0]
        and outer[1] - _TOUCH <= inner[1]
        and inner[0] + inner[2] <= outer[0] + outer[2] + _TOUCH
        and inner[1] + inner[3] <= outer[1] + outer[3] + _TOUCH
        and inner[2] * inner[3] < 0.8 * outer[2] * outer[3]
    )


def _title_pairs(
    rects: Sequence[Rect], bands: Sequence[Band]
) -> Iterator[tuple[int, int, str, float]]:
    """The panels whose titles stand in one line, side by side ("x") or one above the other ("y"),
    each with the scale at which the two clear each other."""
    for i, a in enumerate(rects):
        for j in range(i):
            b = rects[j]
            for x in (True, False):
                at, along, cross, high = (0, 2, 1, 3) if x else (1, 3, 0, 2)
                la, lb = (bands[k].x_title if x else bands[k].y_title for k in (i, j))
                # titles stand in one line only where their frames end (x) or start (y) in one
                ends = (a[1] + a[3], b[1] + b[3]) if x else (a[0], b[0])
                if not la or not lb or abs(ends[0] - ends[1]) > 0.1 * min(a[high], b[high]):
                    continue
                apart = abs(a[at] + a[along] / 2 - b[at] - b[along] / 2)
                if apart > 0.5 * min(a[along], b[along]):
                    yield i, j, "x" if x else "y", 2.0 * apart / (la + lb + 2.0 * _AIR)


def _title_scale(rects: Sequence[Rect], bands: Sequence[Band]) -> float:
    return min([1.0, *(s for *_, s in _title_pairs(rects, bands))])


def _wrapped(
    rects: Sequence[Rect], bands: Sequence[Band], s: float, long: bool
) -> tuple[list[Band], frozenset[tuple[int, str]]]:
    """``bands`` with every title that does not clear its neighbour's at scale ``s`` (``long``: or
    is longer than its own frame, so that it runs past the frame's corner) on two lines, where it
    can break and (left of the page's first frames) the page has room for the line."""
    two: set[tuple[int, str]] = set()
    nested = {i for i, a in enumerate(rects) if any(_holds(b, a) for b in rects if b is not a)}
    for i, (r, b) in enumerate(zip(rects, bands, strict=True)):
        if long:
            over = {"x": b.x_title * s > r[2], "y": b.y_title * s > r[3]}
            two |= {(i, which) for which, yes in over.items() if yes}
    for i, j, which, clear in _title_pairs(rects, bands):
        if clear < s:
            two |= {(i, which), (j, which)}
    two = {t for t in two if t[0] not in nested}  # under an inset's title stand its panel's numbers
    out = list(bands)
    for i, which in sorted(two):
        b = bands[i]
        if which == "x" and b.x_half < 1.0:
            out[i] = replace(out[i], x_title=b.x_title * b.x_half, bottom=b.bottom + b.x_line)
        elif which == "y" and b.y_half < 1.0:
            left = (b.left - b.left_pad + b.y_line) * s + b.left_pad
            if left <= rects[i][0]:
                out[i] = replace(out[i], y_title=b.y_title * b.y_half, left=b.left + b.y_line)
                continue
            two.discard((i, which))
        else:
            two.discard((i, which))
    return out, frozenset(two)


def text_scale(rects: Sequence[Rect], bands: Sequence[Band], page: _Page = _Page()) -> float:
    """The largest scale (at most 1) at which every gap, and the ``page``, holds its text, the
    frames as they are."""
    blocks = _blocks(rects)
    s = _title_scale(rects, bands)
    for x in (True, False):
        for g in [
            *_gaps(rects, bands, blocks, x),
            *_edge(rects, bands, blocks, page, x),
        ]:
            s = min(s, max(0.0, g.size - _AIR - g.pad) / g.band)
    return s


def _lines(values: Sequence[float]) -> list[list[int]]:
    """Indices of ``values`` that are the same line, each line in one list."""
    out: list[list[int]] = []
    for i in sorted(range(len(values)), key=lambda k: values[k]):
        if out and values[i] - values[out[-1][0]] <= _LINE_PX:
            out[-1].append(i)
        else:
            out.append([i])
    return out


def _seated(
    starts: Sequence[float], sizes: Sequence[float], gaps: Sequence[_Gap], s: float, share: float
) -> tuple[list[float], list[float], bool]:
    """The blocks along one direction when those beside a gap too small for its text at scale ``s``
    are smaller by ``share``: the new starts and sizes, and whether every gap holds."""
    short = {k for g in gaps if g.size < g.need(s) for k in (g.first, g.second)}
    gives = [any(abs(a - sizes[k]) <= _SAME * max(a, sizes[k]) for k in short) for a in sizes]
    now = [v * (1.0 - share) if g else v for v, g in zip(sizes, gives, strict=True)]
    slack = [a - b for a, b in zip(sizes, now, strict=True)]
    lines = _lines(starts)
    line_of = {i: n for n, line in enumerate(lines) for i in line}
    room = [min(slack[i] for i in line) for line in lines]  # how far each line may move
    move = [0.0] * len(lines)
    most = list(room)
    ok = True
    for n in range(len(lines)):  # no nearer than the text before it allows ...
        for g in gaps:
            if line_of[g.second] == n and line_of[g.first] != n:
                back = slack[g.first] - move[line_of[g.first]]
                move[n] = max(move[n], g.need(s) - g.size - back)
        ok = ok and move[n] <= room[n] + 1e-6
        move[n] = min(move[n], room[n])
    for n in reversed(range(len(lines))):  # ... nor further than the text after it allows
        for g in gaps:
            if line_of[g.first] == n and line_of[g.second] != n:
                after = most[line_of[g.second]]
                most[n] = min(most[n], after + slack[g.first] - (g.need(s) - g.size))
        most[n] = max(most[n], move[n])
    seats = list(starts)
    for n, line in enumerate(lines):  # the outer edges of the page's frames stay where they are
        part = n / (len(lines) - 1) if len(lines) > 1 else 0.0
        for i in line:
            seats[i] = starts[i] + min(max(room[n] * part, move[n]), most[n])
    return seats, now, ok


def _given(
    rects: Sequence[Rect],
    bands: Sequence[Band],
    blocks: Sequence[Sequence[int]],
    s: float,
    page: _Page,
    most_give: float,
) -> tuple[tuple[Rect, ...], float, bool]:
    """The frames after every gap took what it needs at scale ``s``, the largest share given, and
    whether every gap holds its text."""
    hulls = [_hull([rects[i] for i in b]) for b in blocks]
    seats: list[tuple[list[float], list[float]]] = []
    most, fits = 0.0, True
    for x in (True, False):
        at, along = (0, 2) if x else (1, 3)
        starts, sizes = [h[at] for h in hulls], [h[along] for h in hulls]
        gaps = _gaps(rects, bands, blocks, x)
        if edge := _edge(rects, bands, blocks, page, x):
            end = page.wide if x else page.high or 0.0
            gaps, starts, sizes = [*gaps, *edge], [*starts, end, 0.0], [*sizes, 0.0, 0.0]
            if all(g.first < len(blocks) for g in edge):  # nothing at the near edge
                starts, sizes = starts[:-1], sizes[:-1]
        steps = round(most_give / _GIVE_STEP)
        for k in range(steps + 1):
            share = k * _GIVE_STEP
            new_starts, new_sizes, ok = _seated(starts, sizes, gaps, s, share)
            if ok:
                break
        seats.append((new_starts, new_sizes))
        most, fits = max(most, share), fits and ok
    out = list(rects)
    for k, members in enumerate(blocks):
        left, top, width, height = hulls[k]
        kx = seats[0][1][k] / width if width else 1.0
        ky = seats[1][1][k] / height if height else 1.0
        for i in members:
            r = rects[i]
            out[i] = (
                seats[0][0][k] + (r[0] - left) * kx,
                seats[1][0][k] + (r[1] - top) * ky,
                r[2] * kx,
                r[3] * ky,
            )
    return tuple(out), most, fits


def _steps(top: float, floor: float) -> list[float]:
    n = int((top - floor) / _STEP + 1e-6)
    return [*(round(top - k * _STEP, 4) for k in range(n + 1) if top - k * _STEP > floor), floor]


def plan_room(
    rects: Sequence[Rect],
    bands: Sequence[Band],
    easy: float,
    floor: float,
    start: float = 1.0,
    wide: float = math.inf,
    high: float | None = None,
    most_give: float = MOST_GIVE,
) -> Room:
    """The plan for a page: the largest text scale at or above ``easy`` that needs no change of the
    frames; else the largest one at or above ``floor`` with frames that give at most
    ``most_give`` (two titles in one line that do not clear each other then take two
    lines); else ``floor`` with frames that give as much as they may. ``start`` is the
    largest scale to consider, ``wide`` the page's width. With ``high``, its height, the text also
    has to stay on the page at the left and at the bottom."""
    page = _Page(wide, high)
    start = max(start, floor)
    s = min(start, text_scale(rects, bands, page))
    if s >= easy or s >= start:
        return Room(s, tuple(rects), 0.0, True)
    blocks = _blocks(rects)
    room = Room(floor, tuple(rects), 0.0, False)
    for s in _steps(min(start, easy), floor):
        for long in (True, False, None):  # the most titles on two lines that find room
            now, two = (
                (list(bands), frozenset[tuple[int, str]]())
                if long is None
                else _wrapped(rects, bands, s, long)
            )
            moved, give, fits = _given(rects, now, blocks, s, page, most_give)
            if fits:
                break
        room = Room(s, moved, give, fits and s <= _title_scale(rects, now) + 1e-6, two)
        if room.fits:
            break
    return room
