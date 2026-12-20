"""Split a force-curve trace into approach and retract at the Z turn. Pure.

A force trace is one table: Z goes toward the sample, turns, and comes back.
The turn is found as a *swing* of Z, not as a sign change of its difference:
sensor noise flips the sign of a point-to-point step all the time, so a swing
must exceed a fraction of the whole Z range before it counts. A dwell at the
turn (Z flat) belongs to neither branch; flat points after the last swing (the
instrument sitting still) are dropped and counted.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import ArrayLike, NDArray

__all__ = ["Split", "split_at_turn"]

#: A swing smaller than this fraction of the Z range is noise, not a sweep.
SWING_FRACTION = 0.05


@dataclass(frozen=True)
class Split:
    """Where the sweeps are: ``runs`` are (start, stop) index pairs, stop
    exclusive; ``turn`` is the first run's last index (None for one sweep)."""

    runs: tuple[tuple[int, int], ...]
    turn: int | None
    dropped_tail: int
    notes: tuple[str, ...] = field(default_factory=tuple)


def _turning_points(z: NDArray[np.float64], thr: float) -> list[int]:
    """Indices where Z turns after a swing larger than ``thr``: the first
    point, each swing's extreme, and the last extreme reached."""
    pts = [0]
    cand = 0
    direction = 0
    for i in range(1, len(z)):
        if direction == 0:
            if z[i] - z[cand] > thr:
                direction, cand = 1, i
            elif z[cand] - z[i] > thr:
                direction, cand = -1, i
        elif direction > 0:
            if z[i] > z[cand]:
                cand = i
            elif z[cand] - z[i] > thr:
                pts.append(cand)
                direction, cand = -1, i
        else:
            if z[i] < z[cand]:
                cand = i
            elif z[i] - z[cand] > thr:
                pts.append(cand)
                direction, cand = 1, i
    pts.append(cand)
    return pts


def split_at_turn(z: ArrayLike, turn: int | None = None) -> Split:
    """The sweeps of ``z`` (finite, in time order). ``turn`` overrides the
    automatic turn: approach is ``[0, turn]``, retract ``[turn, end]``."""
    za = np.asarray(z, dtype=float)
    n = len(za)
    if n < 6:
        raise ValueError("a force curve needs at least 6 points")
    if turn is not None:
        if not 2 <= turn <= n - 3:
            raise ValueError(
                f"the turn must leave at least 3 points on each side (row {turn} of {n})"
            )
        return Split(((0, turn + 1), (turn, n)), turn, 0, (f"turn set by hand at row {turn}",))
    span = float(np.max(za) - np.min(za))
    if not span > 0:
        raise ValueError("Z does not change, so there is no sweep to split")
    pts = _turning_points(za, SWING_FRACTION * span)
    if len(pts) <= 2:  # one monotone sweep
        end = pts[-1]
        return Split(((0, end + 1),), None, n - 1 - end, ("one sweep: Z does not turn",))
    runs = tuple((a, b + 1) for a, b in zip(pts[:-1], pts[1:], strict=False))
    dropped = n - 1 - pts[-1]
    notes: list[str] = []
    if len(runs) > 2:
        notes.append(
            f"Z turns {len(runs) - 1} times; the first two sweeps are used "
            "(set the turn by hand to choose another)"
        )
    return Split(runs, pts[1], dropped, tuple(notes))
