"""Where peak labels go, decided the way the screen decides (``lib/peakLabelPlace.ts``; the shared
cases are ``tests/fixtures/wire/peak_labels.json``).

Every dot is at its peak; only the text moves, and a thin leader line joins dot and text when the
text is not right beside the dot. Peaks are decided strongest first, so what is left out is the
weakest. One orientation for the set: horizontal at the usual place when every label is clear so,
else all vertical, centred on its own X. A text box may cross neither the drawn curves, another box,
the legend or another obstacle (table, inset, note) nor the frame; a leader neither another
box, an obstacle nor another leader. Reading rules
(a label that reads as another peak's is a wrong value): no leader passes within a dot radius + 2 px
of ANOTHER peak's dot and no box covers one; a label stands at most 2.5 text heights sideways from
its own dot; the labels keep the left-to-right order of their peaks; boxes whose columns overlap are
0.8 em apart along the text; a leader crosses the curve only as a short straight run in its own
column. Pure layer; pixels with y DOWN (the canvas's convention).
"""

from __future__ import annotations

import math
from collections.abc import Sequence
from dataclasses import dataclass, field

__all__ = ["InkIndex", "Peak", "Placed", "Scene", "leader_path", "place_set"]

Pt = tuple[float, float]
Rect = tuple[float, float, float, float]  # x0, y0, x1, y1

GAP = 2.0
STEP_Y = 3.0
INK_PAD = 3.0  # the curve is sampled every 4 px and snapped to a 4 px grid
LEADER_NEAR = 5.0
CELL = 4.0
DOT_CLEAR = 5.0  # a dot's radius (3 px) + 2
MAX_SIDEWAYS = 2.5  # text heights
END_GAP = 0.8  # em, along the text between boxes whose columns overlap
LINE_PER_EM = 1.3
LEADER_INK_PAD = 2.5  # the ink is sampled every 4 px along a line


@dataclass(frozen=True)
class Peak:
    x: float
    y: float
    dip: bool
    strength: float
    w: float  # the text's length along its line
    h: float  # its line height
    em: float = 0.0  # the font size in px (0: the line height over 1.3, the canvas's ratio)

    @property
    def font_px(self) -> float:
        return self.em or self.h / LINE_PER_EM


class InkIndex:
    """Drawn-curve samples bucketed on a grid: ``hits(rect, pad)``."""

    def __init__(self, xs: Sequence[float], ys: Sequence[float], cell: float = CELL) -> None:
        self.cell = cell
        self.cells: dict[tuple[int, int], list[Pt]] = {}
        for x, y in zip(xs, ys, strict=True):
            self.cells.setdefault((math.floor(x / cell), math.floor(y / cell)), []).append((x, y))

    def hits(self, r: Rect, pad: float) -> bool:
        c = self.cell
        x0, y0, x1, y1 = r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad
        for cx in range(math.floor(x0 / c), math.floor(x1 / c) + 1):
            for cy in range(math.floor(y0 / c), math.floor(y1 / c) + 1):
                for px, py in self.cells.get((cx, cy), ()):
                    if x0 <= px <= x1 and y0 <= py <= y1:
                        return True
        return False


@dataclass(frozen=True)
class Scene:
    frame: Rect
    ink: InkIndex
    legend: Rect | None = None
    # everything else drawn over the plot that text must not cover (a results table, an inset or
    # image, a fit-result box, a note the user wrote): the legend's rules apply
    obstacles: tuple[Rect, ...] = ()
    pad: float = 1.5
    ink_shift: float = 0.277  # of the line height: where a turned note's ink stands against its box


@dataclass
class Placed:
    box: Rect
    dx: float  # the note's pivot relative to the dot, px, y UP
    dy: float
    rot: int
    leader: list[Pt] | None = None


@dataclass
class _Taken:
    boxes: list[Rect] = field(default_factory=list)
    leaders: list[list[Pt]] = field(default_factory=list)
    cols: list[tuple[float, float]] = field(default_factory=list)  # (peak x, box centre x)
    dots: list[Pt] = field(default_factory=list)  # the dots of the placed peaks


def _blocks(s: Scene) -> tuple[Rect, ...]:
    """The legend and every other obstacle."""
    return ((s.legend,) if s.legend else ()) + tuple(s.obstacles)


def _meets(a: Rect, b: Rect, p: float = 0.0) -> bool:
    return a[0] - p < b[2] and b[0] - p < a[2] and a[1] - p < b[3] and b[1] - p < a[3]


def _inside(r: Rect, f: Rect) -> bool:
    return r[0] >= f[0] and r[2] <= f[2] and r[1] >= f[1] and r[3] <= f[3]


def leader_path(dot: Pt, r: Rect) -> list[Pt] | None:
    """The leader from ``dot`` to the text box ``r`` (``lib/noteLeader.ts`` ``leaderPath``)."""
    x0, y0, x1, y1 = r
    dx_out = x0 - dot[0] if dot[0] < x0 else dot[0] - x1 if dot[0] > x1 else 0.0
    dy_out = y0 - dot[1] if dot[1] < y0 else dot[1] - y1 if dot[1] > y1 else 0.0
    if math.hypot(dx_out, dy_out) <= LEADER_NEAR:
        return None
    if dx_out == 0:
        return [dot, (dot[0], y0 if dot[1] < y0 else y1)]
    cy = (y0 + y1) / 2
    return [dot, (dot[0], cy), (x0 if dot[0] < x0 else x1, cy)]


def _segs(p: Sequence[Pt]) -> list[tuple[Pt, Pt]]:
    return list(zip(p[:-1], p[1:], strict=True))


def _segment_hits_rect(a: Pt, b: Pt, r: Rect) -> bool:
    t0, t1 = 0.0, 1.0
    dx, dy = b[0] - a[0], b[1] - a[1]
    for p, q in ((-dx, a[0] - r[0]), (dx, r[2] - a[0]), (-dy, a[1] - r[1]), (dy, r[3] - a[1])):
        if p == 0:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                if t > t1:
                    return False
                t0 = max(t0, t)
            else:
                if t < t0:
                    return False
                t1 = min(t1, t)
    return True


def _sign(v: float) -> int:
    return (v > 0) - (v < 0)


def _orient(a: Pt, b: Pt, c: Pt) -> int:
    return _sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))


def _on(p: Pt, q: Pt, r: Pt) -> bool:
    return min(p[0], q[0]) <= r[0] <= max(p[0], q[0]) and min(p[1], q[1]) <= r[1] <= max(p[1], q[1])


def segments_cross(a: Pt, b: Pt, c: Pt, d: Pt) -> bool:
    o1, o2, o3, o4 = _orient(a, b, c), _orient(a, b, d), _orient(c, d, a), _orient(c, d, b)
    if o1 != o2 and o3 != o4:
        return True
    return (
        (o1 == 0 and _on(a, b, c))
        or (o2 == 0 and _on(a, b, d))
        or (o3 == 0 and _on(c, d, a))
        or (o4 == 0 and _on(c, d, b))
    )


def _path_len(p: Sequence[Pt]) -> float:
    return sum(math.hypot(b[0] - a[0], b[1] - a[1]) for a, b in _segs(p))


def _dist_to_segment(p: Pt, a: Pt, b: Pt) -> float:
    vx, vy = b[0] - a[0], b[1] - a[1]
    l2 = vx * vx + vy * vy
    t = 0.0 if l2 == 0 else max(0.0, min(1.0, ((p[0] - a[0]) * vx + (p[1] - a[1]) * vy) / l2))
    return math.hypot(a[0] + t * vx - p[0], a[1] + t * vy - p[1])


def _others_dots(peaks: Sequence[Peak], skip: int) -> list[Pt]:
    """The dots of every peak but ``skip``, placed or not. A WEAKER peak whose dot lies within a
    dot's clearance of this one's (two dots on top of each other) does not block it: the stronger
    is placed, the weaker is then left out and its dot not drawn, so nothing can be misread."""
    p = peaks[skip]
    out: list[Pt] = []
    for j, q in enumerate(peaks):
        if j == skip:
            continue
        weaker = q.strength < p.strength or (q.strength == p.strength and q.x > p.x)
        if weaker and math.hypot(q.x - p.x, q.y - p.y) <= DOT_CLEAR:
            continue
        out.append((q.x, q.y))
    return out


def _leader_hits_ink(path: Sequence[Pt], ink: InkIndex, pad: float) -> bool:
    """Whether the leader meets the curve. Ink touching it from the dot onward is the dot's own
    peak (a dip's walls beside a leader running down inside it): skipped while it lasts, and for the
    first 16 px; any ink met after that is another curve being crossed."""
    first = True
    own = True
    for a, b in _segs(path):
        length = math.hypot(b[0] - a[0], b[1] - a[1])
        n = max(1, math.ceil(length / 2))
        for i in range(1, n):
            x = a[0] + (b[0] - a[0]) * i / n
            y = a[1] + (b[1] - a[1]) * i / n
            hit = ink.hits((x, y, x, y), pad)
            if first and own:
                if hit or length * i / n < 16:
                    continue
                own = False
            if hit:
                return True
        first = False
    return False


def _leader_blocked(path: Sequence[Pt], t: _Taken, s: Scene, dots: Sequence[Pt]) -> bool:
    for a, b in _segs(path):
        if any(_dist_to_segment(d, a, b) < DOT_CLEAR for d in dots):
            return True
        if any(_segment_hits_rect(a, b, r) for r in _blocks(s)):
            return True
        if any(_segment_hits_rect(a, b, r) for r in t.boxes):
            return True
        for lead in t.leaders:
            if any(segments_cross(a, b, c, d) for c, d in _segs(lead)):
                return True
    return False


def _box_clear(
    box: Rect, s: Scene, t: _Taken, dots: Sequence[Pt], gap: tuple[float, float]
) -> bool:
    gx, gy = gap
    return (
        _inside(box, s.frame)
        and not s.ink.hits(box, max(s.pad, INK_PAD))
        and not any(_meets(box, r) for r in _blocks(s))
        and not any(
            o[0] - gx < box[2] and box[0] - gx < o[2] and o[1] - gy < box[3] and box[1] - gy < o[3]
            for o in t.boxes
        )
        and not any(
            box[0] - DOT_CLEAR < d[0] < box[2] + DOT_CLEAR
            and box[1] - DOT_CLEAR < d[1] < box[3] + DOT_CLEAR
            for d in dots
        )
        and not any(_segment_hits_rect(a, b, box) for lead in t.leaders for a, b in _segs(lead))
    )


def _order(peaks: Sequence[Peak]) -> list[int]:
    return sorted(range(len(peaks)), key=lambda i: (-peaks[i].strength, peaks[i].x))


def _under_placed(p: Peak, t: _Taken) -> bool:
    """A peak whose dot lies on a placed (stronger) peak's dot is left out: two labels for one spot
    cannot both be read."""
    return any(math.hypot(d[0] - p.x, d[1] - p.y) <= DOT_CLEAR for d in t.dots)


def _usual_box(p: Peak, s: Scene) -> Rect:
    left = p.x + 6 if p.x + 6 + p.w <= s.frame[2] else p.x - 6 - p.w
    return (left, p.y - GAP - p.h, left + p.w, p.y - GAP)


def _place_horizontal(peaks: Sequence[Peak], s: Scene) -> list[Placed | None]:
    t = _Taken()
    out: list[Placed | None] = [None] * len(peaks)
    for i in _order(peaks):
        p = peaks[i]
        if _under_placed(p, t):
            continue
        box = _usual_box(p, s)
        gap = (max(s.pad, END_GAP * p.font_px), s.pad)
        if not _box_clear(box, s, t, _others_dots(peaks, i), gap):
            continue
        t.boxes.append(box)
        t.dots.append((p.x, p.y))
        out[i] = Placed(box, box[0] - p.x, p.y - box[3], 0)
    return out


def _bottoms(p: Peak, f: Rect) -> list[float]:
    home = p.y + GAP + p.w if p.dip else p.y - GAP
    lo = f[1] + p.w
    out: list[float] = []
    d = 0.0
    while d <= f[3] - f[1]:
        for b in [home] if d == 0 else [home - d, home + d]:
            if lo <= b <= f[3]:
                out.append(b)
        d += STEP_Y
    return out


def _place_vertical(peaks: Sequence[Peak], s: Scene) -> list[Placed | None]:
    t = _Taken()
    out: list[Placed | None] = [None] * len(peaks)
    for i in _order(peaks):
        p = peaks[i]
        if _under_placed(p, t):
            continue
        dots = _others_dots(peaks, i)
        gap = (s.pad, max(s.pad, END_GAP * p.font_px))
        reach = MAX_SIDEWAYS * p.h
        best: tuple[float, Rect, list[Pt] | None] | None = None
        tries = _bottoms(p, s.frame)
        step = (p.h + 3) / 6
        max_shift = math.floor(reach / step)
        for k in range(max_shift + 1):
            if best and k * step * 1.5 >= best[0]:
                break
            for sign in [1] if k == 0 else [1, -1]:
                shift = sign * k * step
                pivot_x = p.x + shift + s.ink_shift * p.h
                for bottom in tries:
                    box: Rect = (pivot_x - p.h, bottom - p.w, pivot_x, bottom)
                    if not _box_clear(box, s, t, dots, gap):
                        continue
                    centre = (box[0] + box[2]) / 2
                    if any(
                        (p.x - ox > 0 and centre < oc - 0.5) or (p.x - ox < 0 and centre > oc + 0.5)
                        for ox, oc in t.cols
                    ):
                        continue  # the labels keep the left-to-right order of their peaks
                    lead = leader_path((p.x, p.y), box)
                    if lead and _leader_blocked(lead, t, s, dots):
                        continue
                    crosses = lead is not None and _leader_hits_ink(lead, s.ink, LEADER_INK_PAD)
                    length = _path_len(lead) if lead else 0.0
                    if crosses and not (lead is not None and len(lead) == 2 and length <= reach):
                        continue  # across the curve only as a short straight run in its own column
                    cost = length + abs(shift) * 1.5 + (50.0 if crosses else 0.0)
                    if best is None or cost < best[0]:
                        best = (cost, box, lead)
                    if not crosses:
                        break
        if best is None:
            continue
        _cost, box, lead = best
        t.boxes.append(box)
        if lead:
            t.leaders.append(lead)
        t.cols.append((p.x, (box[0] + box[2]) / 2))
        t.dots.append((p.x, p.y))
        out[i] = Placed(box, box[2] - p.x, p.y - box[3], 90, lead)
    return out


def place_set(peaks: Sequence[Peak], s: Scene) -> tuple[str, list[Placed | None]]:
    """``("horizontal", placed)`` if every label is clear at its usual place, else vertical."""
    h = _place_horizontal(peaks, s)
    left_h = sum(v is None for v in h)
    if left_h == 0:
        return "horizontal", h
    v = _place_vertical(peaks, s)
    return ("horizontal", h) if left_h < sum(x is None for x in v) else ("vertical", v)
