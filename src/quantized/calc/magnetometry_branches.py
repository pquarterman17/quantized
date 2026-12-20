"""Split a field sweep into its monotonic runs and pick the loop's two branches.

Pure calc layer. A loop is read from one ascending and one descending run of the
field. The runs used to be cut at EVERY change of sign of the field step, so a field
readback that jitters by a few Oe (a magnet settling, a Hall probe at low field)
cut a branch into pieces: the longest piece then stopped short of M = 0 and the
loop reported "No M=0 crossing" on a branch that does cross it.

The sweep has turned only once the field has come back from its extreme by more than
the size of the readback jitter (six median field steps, between 1 % and 5 % of the
field range). Measuring from the extreme, not run by run, also works when the jitter
is larger than the step, where no single run is longer than the jitter. A real reversal
(a minor loop, the turn at either field end) is far larger than that and still splits.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

__all__ = ["Branches", "reversal_tolerance", "split_runs", "split_branches"]

#: Coming back by no more than this many median field steps is jitter, not a turn.
_JITTER_STEPS = 6.0
#: ... and never less than this share of the field range ...
_JITTER_SPAN = 0.01
#: ... nor more than this, so a coarsely stepped loop does not lose its real turns.
_JITTER_CAP = 0.05


def reversal_tolerance(h: NDArray[np.float64]) -> float:
    """Field travel back from an extreme below which it is readback jitter and not a turn."""
    if h.size < 3:
        return 0.0
    step = np.abs(np.diff(h))
    step = step[step > 0]
    if step.size == 0:
        return 0.0
    span = float(np.ptp(h))
    return min(max(_JITTER_STEPS * float(np.median(step)), _JITTER_SPAN * span), _JITTER_CAP * span)


def _travel(h: NDArray[np.float64], a: int, b: int) -> float:
    return float(h[b - 1] - h[a]) if b - a >= 2 else 0.0


def split_runs(h: NDArray[np.float64]) -> list[tuple[int, int]]:
    """Runs ``[start, stop)`` of one field direction; readback jitter does not start a run.

    The cut sits at the extreme itself (it starts the next run), as it always did, so a
    loop with a clean sweep is cut exactly where it was.
    """
    n = h.size
    if n < 2:
        return [(0, n)]
    sign = np.sign(np.diff(h))
    sign[sign == 0] = 1.0
    cuts = (np.flatnonzero(np.diff(sign) != 0) + 1).tolist()
    bounds = [0, *cuts, n]
    runs = list(zip(bounds[:-1], bounds[1:], strict=True))
    tol = reversal_tolerance(h)
    if tol <= 0 or len(runs) < 3:
        return runs
    turns = [0]
    direction = 0
    lo = hi = 0  # rows of the lowest and highest field since the last turn
    for k in range(1, n):
        if h[k] >= h[hi]:
            hi = k
        if h[k] < h[lo]:
            lo = k
        if direction >= 0 and h[hi] - h[k] >= tol:
            if direction > 0:
                turns.append(hi)
            direction, lo = -1, k
        elif direction <= 0 and h[k] - h[lo] >= tol:
            if direction < 0:
                turns.append(lo)
            direction, hi = 1, k
    return list(zip(turns, [*turns[1:], n], strict=True))


@dataclass(frozen=True)
class Branches:
    asc_h: NDArray[np.float64]
    asc_m: NDArray[np.float64]
    desc_h: NDArray[np.float64]
    desc_m: NDArray[np.float64]
    virgin_h: NDArray[np.float64]
    virgin_m: NDArray[np.float64]
    #: every run of each direction, longest first, as ``(start, stop)`` rows
    asc_runs: list[tuple[int, int]] = field(default_factory=list)
    desc_runs: list[tuple[int, int]] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def split_branches(
    h: NDArray[np.float64], m: NDArray[np.float64], *, virgin_detect: bool = True
) -> Branches:
    """The loop's ascending and descending branch (the longest run each) and a virgin curve."""
    runs = split_runs(h)
    travel = np.array([_travel(h, a, b) for a, b in runs])
    asc = [k for k in range(len(runs)) if travel[k] > 0]
    desc = [k for k in range(len(runs)) if travel[k] < 0]
    empty = np.array([])
    vh, vm = empty, empty
    if virgin_detect and asc:
        first = asc[0]
        s1, e1 = runs[first]
        if abs(h[s1]) < 0.1 * float(np.max(np.abs(h))) and first == 0:
            vh, vm = h[s1:e1], m[s1:e1]
            asc = asc[1:]

    def ranked(ks: list[int]) -> list[tuple[int, int]]:
        return [runs[k] for k in sorted(ks, key=lambda k: -abs(travel[k]))]

    asc_runs, desc_runs = ranked(asc), ranked(desc)
    notes: list[str] = []
    if len(runs) > 3 and (len(asc_runs) > 1 or len(desc_runs) > 1):
        notes.append(
            f"The field changes direction {len(runs) - 1} times; the longest run of each direction is the branch used."  # noqa: E501
        )
    ah, am = (h[asc_runs[0][0] : asc_runs[0][1]], m[asc_runs[0][0] : asc_runs[0][1]]) if asc_runs else (empty, empty)  # noqa: E501
    dh, dm = (h[desc_runs[0][0] : desc_runs[0][1]], m[desc_runs[0][0] : desc_runs[0][1]]) if desc_runs else (empty, empty)  # noqa: E501
    return Branches(ah, am, dh, dm, vh, vm, asc_runs, desc_runs, notes)
