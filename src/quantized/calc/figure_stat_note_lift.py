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


def lifted_stack(tops: list[float], cap: float, sizes: list[float], gap: float) -> list[float]:
    """``lifted_top`` for letters stacked over one bar: they keep their order, the lowest clears
    ``cap`` and each next one clears the one under it. Returned in the order given."""
    out = list(tops)
    prev: float | None = None
    for i in sorted(range(len(tops)), key=lambda j: tops[j]):
        h = CORNER_LINE_SPACING * sizes[i]
        need = cap + gap + h if prev is None else max(cap + gap + h, prev + h)
        out[i] = max(tops[i], need)
        prev = out[i]
    return out


def _cap_of(n: Mapping[str, Any]) -> float | None:
    cap = n.get("clear_cap")
    ok = isinstance(cap, (int, float)) and not isinstance(cap, bool) and math.isfinite(cap)
    ok = ok and n.get("anchor") != "page" and isinstance(n.get("y"), (int, float))
    return float(cap) if ok else None  # type: ignore[arg-type]


def lift_clear_of_caps(fig: Any, ax: Any, notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``notes`` with ``clear_cap`` / ``clear_at`` taken off and the ``y`` of a letter raised where
    it must be (letters of one bar, ``clear_at``, are lifted as a stack)."""
    k = 72.0 / fig.dpi  # display px to points
    out = [{key: v for key, v in n.items() if key not in ("clear_cap", "clear_at")} for n in notes]
    groups: dict[tuple[float, float], list[int]] = {}
    for i, n in enumerate(notes):
        cap = _cap_of(n)
        if cap is not None:
            groups.setdefault((cap, float(n.get("clear_at") or 0.0)), []).append(i)
    for (cap, _), idx in groups.items():
        xs = [float(notes[i].get("x") or 0.0) for i in idx]
        ys = [float(notes[i]["y"]) for i in idx]
        tops = [ax.transData.transform((x, y))[1] * k for x, y in zip(xs, ys, strict=True)]
        base = ax.transData.transform((xs[0], cap))[1] * k
        sizes = [float(notes[i].get("size") or mpl.rcParams["font.size"]) for i in idx]
        lifted = lifted_stack(tops, base, sizes, CAP_GAP_PT)
        for i, x, t, to in zip(idx, xs, tops, lifted, strict=True):
            if to > t:
                out[i]["y"] = float(ax.transData.inverted().transform((x, to / k))[1])
    return out
