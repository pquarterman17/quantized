"""A page whose narrow gaps cannot hold the X numbers of an upper panel that has the X range of the
panel below: those numbers are left to the panel below and the rest is planned without them, so the
page's text is not shrunk for numbers it would drop anyway (the screen's ``framedBandPlanFor``).

Pure layer: the planner is passed in."""

from __future__ import annotations

import dataclasses
from collections.abc import Callable, Sequence
from typing import Any

__all__ = ["plan_leaving_shared_x", "shares_x_below"]

_TOL = 1e-3  # of the larger span: the screen's SHARED_X_TOL_FRACTION
_DROP_TICKS = 1


def shares_x_below(axes: Sequence[Any], rects: Sequence[Any], insets: Sequence[bool]) -> list[int]:
    """The panels whose nearest panel below (columns overlapping) has their X range and scale."""
    out: list[int] = []
    for i, (left, top, width, height) in enumerate(rects):
        below = [
            j
            for j, (bl, bt, bw, _bh) in enumerate(rects)
            if j != i
            and not insets[j]
            and bt >= top + height - 1
            and min(left + width, bl + bw) - max(left, bl) > 0.5 * min(width, bw)
        ]
        if insets[i] or not below:
            continue
        a, b = axes[i], axes[min(below, key=lambda j: rects[j][1])]
        (a0, a1), (b0, b1) = a.get_xlim(), b.get_xlim()
        tol = _TOL * max(abs(a1 - a0), abs(b1 - b0), 1e-12)
        if a.get_xscale() == b.get_xscale() and abs(a0 - b0) <= tol and abs(a1 - b1) <= tol:
            out.append(i)
    return out


def plan_leaving_shared_x(
    plan_for: Callable[[list[Any]], Any],
    frames: Sequence[Any],
    shared: Sequence[int],
    unchanged: Any,
) -> Any:
    """``plan_for`` of the frames, the X bands of the panels in its ``lost`` taken out. A plan that
    is then not needed at all is ``unchanged`` (scale 1, nothing dropped) with that ``lost``."""
    lost: set[int] = set()
    plan = plan_for(list(frames))
    while True:
        more = [
            i for i in shared if i not in lost and plan is not None and plan.x_drop[i] & _DROP_TICKS
        ]
        if not more:
            if not lost:
                return plan
            return dataclasses.replace(plan or unchanged, lost=tuple(sorted(lost)))
        lost.update(more)
        plan = plan_for(
            [
                dataclasses.replace(f, out=(*f.out[:3], 0.0), x_title_len=0.0) if i in lost else f
                for i, f in enumerate(frames)
            ]
        )
