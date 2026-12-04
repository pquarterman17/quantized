"""Where the boxes of an exported box / violin / strip figure stand (F-428).

An Origin page that groups its boxes by Comments with a proven pitch has its boxes at ``c + (j -
(m - 1) / 2) * 0.8`` inside each group (``frontend/src/lib/statGroupPositions.ts``). The CLIENT
computes the positions and posts them (``x_positions``); this module only checks them and gives the
figure its slot x, so the screen and the figure cannot disagree and no second rule exists here
(``tests/fixtures/wire/stat_box_positions.json`` pins the numbers both sides draw). Without
positions the slots are 1 .. n, as before.
"""

from __future__ import annotations

import math
from collections.abc import Sequence

__all__ = ["positions_or_slots"]


def positions_or_slots(
    x_positions: Sequence[float] | None, n: int, span: float | None = None,
) -> list[float]:
    """The x of each of ``n`` slots: ``x_positions`` (finite, strictly increasing, inside the axis
    ``0.5 .. 0.5 + span``, ``span`` being ``n`` unless the user set a gap between groups) or 1 .. n.
    Anything else is refused, never drawn somewhere else."""
    if x_positions is None:
        return [float(i) for i in range(1, n + 1)]
    xs = [float(x) for x in x_positions]
    if len(xs) != n:
        raise ValueError(f"x_positions must have one entry per group ({n}), got {len(xs)}")
    top = 0.5 + (n if span is None else float(span))
    if not math.isfinite(top) or not all(math.isfinite(x) and 0.5 <= x <= top for x in xs):
        raise ValueError("x_positions must lie inside the axis 0.5 .. 0.5 + span")
    if any(b <= a for a, b in zip(xs, xs[1:], strict=False)):
        raise ValueError("x_positions must be strictly increasing")
    return xs
