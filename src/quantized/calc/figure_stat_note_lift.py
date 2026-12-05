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

__all__ = ["CAP_GAP_PT", "lift_clear_of_caps", "lifted_top"]

CAP_GAP_PT = 3.0


def lifted_top(top: float, cap: float, size: float, gap: float) -> float:
    """The note's top with its box ``gap`` over ``cap``: ``top``, or higher when it must be (one
    unit, y up)."""
    return max(top, cap + gap + CORNER_LINE_SPACING * size)


def lift_clear_of_caps(fig: Any, ax: Any, notes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """``notes`` with ``clear_cap`` taken off and the note's ``y`` raised where it must be."""
    out: list[dict[str, Any]] = []
    k = 72.0 / fig.dpi  # display px to points
    for n in notes:
        cap = n.get("clear_cap")
        n = {key: v for key, v in n.items() if key != "clear_cap"}
        ok = isinstance(cap, (int, float)) and not isinstance(cap, bool) and math.isfinite(cap)
        if ok and n.get("anchor") != "page" and isinstance(n.get("y"), (int, float)):
            size = float(n.get("size") or mpl.rcParams["font.size"])
            x = float(n.get("x", 0.0))
            _, top = ax.transData.transform((x, float(n["y"])))
            _, base = ax.transData.transform((x, float(cap)))
            to = lifted_top(top * k, base * k, size, CAP_GAP_PT)
            if to > top * k:
                n["y"] = float(ax.transData.inverted().transform((0.0, to / k))[1])
        out.append(n)
    return out
