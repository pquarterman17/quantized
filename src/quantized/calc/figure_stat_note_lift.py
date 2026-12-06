"""A significance letter over a bar stays clear of that bar's error-bar cap (the canvas twin is
``components/Stage/statNoteClearCap.ts``, pinned by ``tests/fixtures/wire/stat_note_lift.json``).

Origin gives the letter's place in data units; the text has a size in points, so on a short plot the
letter's box reaches down over the cap. The stage sends ``clear_cap`` (the cap's value) for a letter
that stands over a bar with its anchor at or above the cap; the figure raises the letter, never
lowers it, until the bottom of its box is ``CAP_GAP_PT`` points over the cap. Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from typing import Any

import matplotlib as mpl

from quantized.calc.figure_note_text import CORNER_LINE_SPACING

__all__ = ["CAP_GAP_PT", "lift_clear_of_caps", "lifted_stack", "lifted_top"]

CAP_GAP_PT = 3.0


def lifted_top(top: float, cap: float, size: float, gap: float) -> float:
    """The note's top with its box ``gap`` over ``cap``: ``top``, or higher when it must be (one
    unit, y up)."""
    return max(top, cap + gap + CORNER_LINE_SPACING * size)


def lifted_stack(
    tops: list[float], cap: float, sizes: list[float], gap: float, others: list[float] | None = None
) -> list[float]:
    """``lifted_top`` for letters stacked over one bar: they keep their order, the lowest clears
    ``cap``, each next one clears the one under it, and none crosses a line of ``others`` (a
    bracket, the frame's top edge): a box a line would cross is lifted to sit over it. One unit,
    y up; returned in the order given."""
    out = list(tops)
    lines = sorted(o for o in (others or []) if o > cap)
    prev: float | None = None
    for i in sorted(range(len(tops)), key=lambda j: tops[j]):
        h = CORNER_LINE_SPACING * sizes[i]
        t = max(tops[i], cap + gap + h, prev + h if prev is not None else -math.inf)
        for o in lines:
            if o < t and t - h < o + gap:
                t = o + gap + h
        out[i] = t
        prev = t
    return out


def _cap_of(n: Mapping[str, Any]) -> float | None:
    cap = n.get("clear_cap")
    ok = isinstance(cap, (int, float)) and not isinstance(cap, bool) and math.isfinite(cap)
    ok = ok and n.get("anchor") != "page" and isinstance(n.get("y"), (int, float))
    return float(cap) if ok else None  # type: ignore[arg-type]


def _rise_of(n: Mapping[str, Any]) -> float:
    """Points a value over the cap takes (``clear_rise``): the letter clears that much more."""
    rise = n.get("clear_rise")
    if isinstance(rise, bool) or not isinstance(rise, (int, float)):
        return 0.0
    return float(rise) if math.isfinite(rise) and rise > 0 else 0.0


def _lines_of(n: Mapping[str, Any]) -> list[float]:
    over = n.get("clear_over")
    if not isinstance(over, list):
        return []
    return [float(v) for v in over if isinstance(v, (int, float)) and math.isfinite(v)]


def _lift(fig: Any, ax: Any, notes: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], float]:
    """The notes lifted on the axes as they stand, and how far (points) the highest box rises
    above the frame's top edge."""
    k: float = 72.0 / fig.dpi  # display px to points
    out = [{key: v for key, v in n.items() if key not in _KEYS} for n in notes]
    groups: dict[tuple[float, float], list[int]] = {}
    rises: dict[tuple[float, float], float] = {}
    for i, n in enumerate(notes):
        cap = _cap_of(n)
        if cap is not None:
            groups.setdefault((cap, float(n.get("clear_at") or 0.0)), []).append(i)
            rises[(cap, float(n.get("clear_at") or 0.0))] = _rise_of(n)
    ylim = ax.get_ylim()
    frame_value = max(ylim)
    rise = 0.0
    for (cap, at), idx in groups.items():
        xs = [float(notes[i].get("x") or 0.0) for i in idx]
        x0 = xs[0]

        def up(v: float, x: float = x0) -> float:
            return float(ax.transData.transform((x, v))[1]) * k

        tops = [up(float(notes[i]["y"]), x) for x, i in zip(xs, idx, strict=True)]
        lines = sorted({v for i in idx for v in _lines_of(notes[i])} | {frame_value})
        sizes = [float(notes[i].get("size") or mpl.rcParams["font.size"]) for i in idx]
        floor = up(cap) + rises[(cap, at)]
        lifted = lifted_stack(tops, floor, sizes, CAP_GAP_PT, [up(v) for v in lines])
        for i, x, t, to in zip(idx, xs, tops, lifted, strict=True):
            rise = max(rise, to - up(frame_value, x))
            if to > t:
                out[i]["y"] = float(ax.transData.inverted().transform((x, to / k))[1])
    return out, rise


_KEYS = ("clear_cap", "clear_at", "clear_over", "clear_rise")
_EDGE_PT = 2.0  # the room kept between a letter over the frame and the figure's edge


def lift_clear_of_caps(fig: Any, ax: Any, notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``notes`` with the ``clear_*`` keys taken off and the ``y`` of a letter raised where it must
    be (letters of one bar, ``clear_at``, are lifted as a stack; a box the frame's top edge or a
    bracket would cross is lifted over it). A letter standing over the frame needs room in the top
    margin: the axes' top is lowered by what the figure lacks, the axis range is left alone."""
    if not any(_cap_of(n) is not None for n in notes):
        return [{key: v for key, v in n.items() if key not in _KEYS} for n in notes]
    out, rise = _lift(fig, ax, notes)
    for _ in range(3):
        pos = ax.get_position()
        room = (1.0 - pos.y1) * fig.get_figheight() * 72.0
        short = rise + _EDGE_PT - room
        if short <= 0.5:
            break
        cut = min(short / (fig.get_figheight() * 72.0), pos.height * 0.5)
        ax.set_position((pos.x0, pos.y0, pos.width, pos.height - cut))
        out, rise = _lift(fig, ax, notes)
    return out
