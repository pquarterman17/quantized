"""A page's significance stars keep clear of every line, box and other star, at their bracket.

The canvas twin is ``components/Stage/statStarLayout.ts``; both read
``tests/fixtures/wire/star_layout.json``. Origin writes each star's place against ITS font and does
not avoid anything: on a dense page (many brackets over the whiskers) the stars land on a whisker
cap, on another bracket's bar, or on each other. One rule, in one length unit with y UP:

* a star belongs to the bracket whose span holds its x (the one whose bar is nearest its y);
* its box (``w`` wide, ``h`` tall) is tried over the bar (``bc``, ``gap`` above it), then under it
  (``tc``, inside the bracket), the side Origin wrote it on first; for each side it slides along the
  bracket (its centre never leaves the bracket's span) and, only when no slide is free, moves up
  (or down) by a share of its height;
* a place is free when the box, grown by ``pad``, meets no obstacle (a whisker, a cap, a box, a
  bracket's arm or bar: all rectangles), no star placed before it, and stays inside the frame;
* a star that would land inside its bracket (on the side Origin did not write it) first tries the
  outside again with the overhang below, so it stays outside whenever any free place there exists;
* when no place inside the span is free, the centre may pass an end of the bracket by up to
  :data:`OVERHANG` of the box's width (the box still touches the bracket's end): the nearest free
  place of that wider reach, at the bar's side and lift order as above;
* the nearest free place wins; with none free, the place that meets the fewest things (a star on
  another star counts ten lines); a star with no place at all keeps the bar-clear place it has.

Pure layer: no matplotlib.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

__all__ = ["layout_stars", "star_width"]

Rect = tuple[float, float, float, float]  # x0, y0, x1, y1 with x0 <= x1, y0 <= y1
ASTERISK_EM = 0.4  # an asterisk's advance, in font sizes (Arimo 0.39, DejaVu 0.5)
CHAR_EM = 0.6
LIFTS = {"over": 2, "under": 1}  # how many lifts a side may take before the other is tried
STAR_HIT = 10  # a star on another star is worse than a star on a line
OVERHANG = 0.75  # share of its width a star may stand past its bracket's end (no place inside)
_FINE = 12.0  # the overhang search slides in steps of this fraction of the width
_TOP = 0.6  # a lift is this share of the box's height
INK_SHARE = 0.6  # the share of a star's box its glyph fills (an asterisk sits in the top of it)


def star_width(text: str, font: float) -> float:
    """The box width of ``text`` set at ``font`` (``*`` is narrow)."""
    return sum(ASTERISK_EM if c == "*" else CHAR_EM for c in text) * font


def _hits(box: Rect, rects: Sequence[Rect], pad: float) -> int:
    x0, y0, x1, y1 = box
    return sum(
        1
        for r in rects
        if r[0] - pad < x1 and r[2] + pad > x0 and r[1] - pad < y1 and r[3] + pad > y0
    )


_Best = tuple[tuple[int, int, float], tuple[float, str, float]]


def _search(
    s: dict[str, Any],
    bar: float,
    near: Sequence[Rect],
    placed: Sequence[Rect],
    frame: Rect,
    gap: float,
    pad: float,
    reach: float = 0.0,
    fine: bool = False,
    only: str | None = None,
) -> _Best | None:
    """The cheapest place of one star at ``pad``: (fewest things met, nearest side/lift, slide).
    Its centre stays within ``reach`` of the bracket's span (0: inside it)."""
    w, h, cx0, y0 = float(s["w"]), float(s["h"]), float(s["cx"]), float(s["y"])
    x1, x2 = float(s["x1"]), float(s["x2"])
    left, floor, right, ceil = frame
    sides = ("over", "under") if s["anchor"] == "bc" or y0 - bar > gap else ("under", "over")
    step = max(w / (_FINE if fine else 3.0), 1e-6)
    n = int((max(x2 - x1, 0.0) + 2 * reach) / step) + 1
    slides = {0.0, *(k * step * sg for k in range(1, n + 1) for sg in (1, -1))}
    offsets = sorted(slides, key=lambda d: (abs(d), -d))
    best: _Best | None = None
    for si, side in enumerate(sides):
        if only is not None and side != only:
            continue
        for lift in range(LIFTS[side] + 1):
            if side == "over":
                bottom = bar + gap + lift * _TOP * h
                anchor, yy = "bc", bottom
            else:
                top = bar - gap - lift * _TOP * h
                bottom, anchor, yy = top - h, "tc", top
            if bottom < floor or bottom + h > ceil:
                continue
            for d in offsets:
                cx = cx0 + d
                if not (x1 - reach <= cx <= x2 + reach) or cx - w / 2 < left or cx + w / 2 > right:
                    continue
                box = (cx - w / 2, bottom, cx + w / 2, bottom + h)
                bad = _hits(box, near, pad) + STAR_HIT * _hits(box, placed, pad)
                if bad and lift:
                    continue  # a place that meets something stays at the bar: never drifts
                cost = (bad, si * (max(LIFTS.values()) + 1) + lift, abs(d))
                if best is None or cost < best[0]:
                    best = (cost, (cx, anchor, yy))
    return best


def _overhang(
    s: dict[str, Any],
    bar: float,
    near: Sequence[Rect],
    placed: Sequence[Rect],
    frame: Rect,
    gap: float,
    pad: float,
    only: str | None = None,
) -> _Best | None:
    """No free place inside the span: the nearest free place that has the star's centre past an end
    of its bracket by at most :data:`OVERHANG` of its width (its box still touches the bracket's
    end), at ``pad``, a third of it and none, sliding in fine steps (a gap between two lines is
    narrower than the coarse step), the frame's sides given ``2 * pad / 3`` of slack. None when
    that is no free place either."""
    reach = OVERHANG * float(s["w"])
    slack = 2.0 * pad / 3.0  # the box's side room has no glyph: it may pass the frame this far
    wide = (frame[0] - slack, frame[1], frame[2] + slack, frame[3])
    for p in (pad, pad / 3.0, 0.0):
        found = _search(s, bar, near, placed, wide, gap, p, reach, fine=True, only=only)
        if found is not None and not found[0][0]:
            return found
    return None


def layout_stars(
    stars: Sequence[dict[str, Any]],
    obstacles: Sequence[Rect],
    frame: Rect,
    gap: float,
    pad: float,
) -> list[tuple[float, str, float] | None]:
    """``(cx, anchor, y)`` per star, or None where no place exists (the star keeps its own).

    Each star: ``cx``, ``y``, ``anchor`` ("tc"/"bc"), ``w``, ``h`` and its bracket ``x1``, ``x2``,
    ``bar`` (a star with ``bar`` None has no bracket and is not moved). When no place is free at
    ``pad``, the search runs again at a third of it (the glyph's own side room) before it settles
    for the place that meets the fewest things."""
    placed: list[Rect] = []
    out: list[tuple[float, str, float] | None] = []
    for s in stars:
        bar = s.get("bar")
        if bar is None:
            out.append(None)
            continue
        w, h = float(s["w"]), float(s["h"])
        near = [
            r
            for r in obstacles
            if r[2] >= float(s["x1"]) - w
            and r[0] <= float(s["x2"]) + w
            and r[3] >= bar - 6 * h
            and r[1] <= bar + 6 * h
        ]
        best = _search(s, bar, near, placed, frame, gap, pad)
        if best is not None and best[0][0]:
            tight = _search(s, bar, near, placed, frame, gap, pad / 3.0)
            if tight is not None and not tight[0][0]:
                best = tight
        used_h = h
        if best is not None and not best[0][0] and best[0][1]:
            # nested brackets: the star's INK (an asterisk fills about the top 60 % of its box)
            # between two bars, at the bar, beats a free place only reached by lifting past a bar
            low = dict(s, h=h * INK_SHARE)
            snug = _search(low, bar, near, placed, frame, gap / 2.0, pad * 0.2)
            if snug is None or snug[0][0]:  # no room beside its neighbour: slide past the end
                snug = _search(low, bar, near, placed, frame, gap / 2.0, pad * 0.2,
                               reach=OVERHANG * w, fine=True)
            if snug is not None and not snug[0][0] and snug[0][1] < best[0][1]:
                best, used_h = snug, h * INK_SHARE
        if best is not None and best[0][0]:
            best = _overhang(s, bar, near, placed, frame, gap, pad) or best
        outer = "over" if s["anchor"] == "bc" or float(s["y"]) - bar > gap else "under"
        if best is not None and ("over" if best[1][1] == "bc" else "under") != outer:
            # Origin's side is outside its bracket: a star that fell inside it (no room beside its
            # neighbour or the arm's cap) stands past the bracket's end on the outside instead
            wide = _overhang(s, bar, near, placed, frame, gap, pad, only=outer)
            best = wide or best
        if best is None:
            out.append(None)
            continue
        cx, anchor, yy = best[1]
        bottom = yy if anchor == "bc" else yy - used_h
        placed.append((cx - w / 2, bottom, cx + w / 2, bottom + used_h))
        out.append(best[1])
    return out
