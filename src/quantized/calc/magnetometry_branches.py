"""Split a field sweep into its monotonic runs and pick the loop's two branches.

Pure calc layer. A loop is read from one ascending and one descending run of the
field. The runs used to be cut at EVERY change of sign of the field step, so a field
readback that jitters by a few Oe (a magnet settling, a Hall probe at low field)
cut a branch into pieces: the longest piece then stopped short of M = 0 and the
loop reported "No M=0 crossing" on a branch that does cross it.

The sweep has turned only once the field has come back from its extreme by more than
readback jitter can account for. That is judged from the data, not from a share of the
field range: the jitter is measured (the scatter of the second difference of the readings,
which a steady sweep leaves at zero), and a return counts as a reversal once it is larger
than seven times that scatter and at least three field steps. A deliberate minor loop or
a small reversal sweep is monotonic over many points and passes that test at any size,
including well under 1 % of the field range, where the old 1-5 % clamp merged it into the
main branch. Measuring from the extreme, not run by run, also works when the jitter is
larger than the step, where no single run is longer than the jitter.
"""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

__all__ = ["Branches", "reversal_tolerance", "split_runs", "split_branches"]

#: A return is a reversal once it is this many times the measured readback scatter ...
_JITTER_SIGMAS = 9.0
#: ... and at least this many median field steps (a one- or two-step wiggle of a clean sweep
#: is not a turn) ...
_MIN_STEPS = 3.0
#: ... but never so much that the real turns of a coarsely stepped loop are lost.
_JITTER_CAP = 0.25


def _readback_scatter(h: NDArray[np.float64]) -> float:
    """Scatter of the field readings about a steady sweep (0 for a clean one).

    The second difference of a steady sweep is zero and that of independent readback noise
    ``s`` has variance ``6 s**2``; a robust spread (MAD) of it ignores the few rows where the
    step changes (a dense stretch at low field) or the sweep turns.
    """
    if h.size < 5:
        return 0.0
    d2 = np.diff(h, 2)
    return float(1.4826 * np.median(np.abs(d2 - np.median(d2))) / np.sqrt(6.0))


def reversal_tolerance(h: NDArray[np.float64]) -> float:
    """Field travel back from an extreme below which it is readback jitter and not a turn."""
    if h.size < 3:
        return 0.0
    step = np.abs(np.diff(h))
    step = step[step > 0]
    if step.size == 0:
        return 0.0
    span = float(np.ptp(h))
    tol = max(_JITTER_SIGMAS * _readback_scatter(h), _MIN_STEPS * float(np.median(step)))
    return min(tol, _JITTER_CAP * span)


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


def _lies_inside_loop(
    h: NDArray[np.float64],
    m: NDArray[np.float64],
    first: tuple[int, int],
    asc: tuple[int, int],
) -> bool:
    """Whether the low-field rows of ``first`` run inside the loop, beyond their scatter.

    Point symmetry turns the ascending branch into the descending one. A real descending
    branch lies on that reflection; an initial curve lies between it and the ascending
    branch. False when the data cannot tell, so the run stays a branch. One reading is
    not enough: with a small remanence, noise alone puts it in the middle.
    """
    s1, e1 = first
    near = np.abs(h[s1:e1]) < 0.1 * float(np.max(np.abs(h)))
    h1, m1 = h[s1:e1][near], m[s1:e1][near]
    if h1.size < 3:
        return False
    up = np.argsort(h[asc[0] : asc[1]])
    ha, ma = h[asc[0] : asc[1]][up], m[asc[0] : asc[1]][up]
    # The middle of the loop from the two ends of the ascending branch, at matching fields (the
    # whole data holds one end twice, which tilts a sample with no plateau).
    reach = min(float(ha[-1]), -float(ha[0]))
    k = max(3, ha.size // 50)
    top = ma[ha <= reach][-k:]
    bottom = ma[ha >= -reach][:k]
    if reach <= 0 or top.size < 3 or bottom.size < 3:
        return False
    mid = 0.5 * float(np.median(top) + np.median(bottom))
    reflected = 2.0 * mid - np.interp(-h1, ha, ma)
    gap = float(np.mean(reflected - np.interp(h1, ha, ma)))
    diff = reflected - m1
    inside = float(np.mean(diff))
    # Point scatter: of the whole sweep (moment noise) or of these rows (field jitter too).
    local = float(np.std(np.diff(diff), ddof=1))
    scatter = max(_readback_scatter(m) * np.sqrt(2.0), local / np.sqrt(2.0))
    error = scatter * np.sqrt(1.0 / h1.size + 1.0 / k)
    # A sample with no hysteresis has no loop to be inside of: the opening must show too.
    return bool(gap > 4.0 * error and inside > 4.0 * error and inside > 0.25 * gap)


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
    virgin_note = ""
    if virgin_detect and asc and desc and desc[0] == 0:
        # The same initial curve measured toward negative field. It starts inside the loop: far
        # closer to the middle of the moment range than the ascending branch is at that field,
        # and its low-field rows stay inside (a sweep from remanence does not).
        s1, e1 = runs[0]
        s2, e2 = runs[max(asc, key=lambda k: travel[k])]
        mid = 0.5 * float(np.max(m) + np.min(m))
        up = np.argsort(h[s2:e2])
        remanence = abs(float(np.interp(h[s1], h[s2:e2][up], m[s2:e2][up])) - mid)
        if abs(h[s1]) < 0.1 * float(np.max(np.abs(h))) and abs(m[s1] - mid) < min(
            0.5 * remanence, 0.05 * float(np.ptp(m))
        ) and _lies_inside_loop(h, m, (s1, e1), (s2, e2)):
            vh, vm = h[s1:e1], m[s1:e1]
            desc = desc[1:]
            if not desc:
                virgin_note = (
                    "The only descending sweep starts at zero field and zero moment: it is the "
                    "initial (virgin) curve, not a loop branch."
                )

    def ranked(ks: list[int]) -> list[tuple[int, int]]:
        return [runs[k] for k in sorted(ks, key=lambda k: -abs(travel[k]))]

    asc_runs, desc_runs = ranked(asc), ranked(desc)
    notes: list[str] = [virgin_note] if virgin_note else []
    if len(runs) > 3 and (len(asc_runs) > 1 or len(desc_runs) > 1):
        notes.append(
            f"The field changes direction {len(runs) - 1} times; the longest run of each direction is the branch used."  # noqa: E501
        )
    ah, am = (h[asc_runs[0][0] : asc_runs[0][1]], m[asc_runs[0][0] : asc_runs[0][1]]) if asc_runs else (empty, empty)  # noqa: E501
    dh, dm = (h[desc_runs[0][0] : desc_runs[0][1]], m[desc_runs[0][0] : desc_runs[0][1]]) if desc_runs else (empty, empty)  # noqa: E501
    return Branches(ah, am, dh, dm, vh, vm, asc_runs, desc_runs, notes)
