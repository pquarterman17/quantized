"""Zero crossings of a loop branch: all of them, and the one that is the switching.

Pure calc layer. ``_interp_crossing`` (ported from MATLAB ``interpCrossing``) picks
the crossing with the steepest single step. On a measured branch that rule can be
fooled by noise: one outlying sample on a flat plateau makes TWO crossings, each
steeper over its one step than the real, gradual switching, and the "coercivity"
lands far up the tail. :func:`robust_crossing` keeps only the crossings where the
branch really changes sign (the median of the points either side has opposite
signs) and ranks those by the steepest single step, so a lone point
cannot win. It says how many crossings it saw and rejected.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["CrossingChoice", "robust_crossing"]

_EPS = float(np.finfo(float).eps)


def crossings(
    x: NDArray[np.float64], y: NDArray[np.float64], target_y: float
) -> list[tuple[float, float, int, int]]:
    """Every crossing of ``y`` through ``target_y``: ``(x, step slope, i_left, i_right)``.

    A sample landing EXACTLY on ``target_y`` is a crossing too (a run of such
    samples counts once, at the mean x, and only when its nearest neighbours
    straddle the target or the run ends the array); a touch (``+, 0, +``) is not.
    """
    dy = y - target_y
    n = dy.size
    found: list[tuple[float, float, int, int]] = []
    for i in np.flatnonzero(dy[:-1] * dy[1:] < 0):
        xc = float(x[i] - dy[i] * (x[i + 1] - x[i]) / (dy[i + 1] - dy[i]))
        slope = float(abs(dy[i + 1] - dy[i]) / max(abs(x[i + 1] - x[i]), _EPS))
        found.append((xc, slope, int(i), int(i) + 1))
    zero = np.flatnonzero(dy == 0)
    if zero.size:
        breaks = np.flatnonzero(np.diff(zero) > 1)
        for a, b in zip(
            np.concatenate([[zero[0]], zero[breaks + 1]]),
            np.concatenate([zero[breaks], [zero[-1]]]),
            strict=True,
        ):
            lo, hi = int(a) - 1, int(b) + 1
            if lo >= 0 and hi < n and not dy[lo] * dy[hi] < 0:
                continue  # touch, or a NaN neighbour: not a crossing
            if lo < 0 and hi >= n:
                continue  # all samples on target: no defined crossing
            i0, i1 = max(lo, int(a)), min(hi, int(b))
            slope = float(abs(dy[i1] - dy[i0]) / max(abs(x[i1] - x[i0]), _EPS))
            if math.isfinite(slope):
                found.append((float(np.mean(x[a : b + 1])), slope, i0, i1))
    return found


def _interp_crossing(x: NDArray[np.float64], y: NDArray[np.float64], target_y: float) -> float:
    """x where y crosses target_y (steepest single step wins). Port of interpCrossing.

    A sample landing EXACTLY on ``target_y`` is a crossing too, at that sample's
    x. MATLAB's strict ``dy(i)*dy(i+1) < 0`` test (ported verbatim before) sees
    a product of 0 on both sides of such a sample and drops the crossing, so a
    field sweep logged at exactly H = 0 reported no remanence (Mr NaN) and a
    grid that hits M = 0 reported no coercivity. Intent is ported, not the bug.
    """
    found = crossings(x, y, target_y)
    if not found:
        return float("nan")
    return found[int(np.argmax([c[1] for c in found]))][0]


def _gap(x: NDArray[np.float64], i0: int, i1: int) -> float:
    if i1 - i0 > 1:  # a reading exactly on the target: the crossing is measured, not interpolated
        return 0.0
    # Field readback jitter can put the chosen pair close together by chance: the typical
    # spacing around the crossing says how well the field is known there.
    near = np.abs(np.diff(x[max(0, i0 - 4) : i1 + 5]))
    return float(max(abs(x[i1] - x[i0]), np.median(near)))


@dataclass(frozen=True)
class CrossingChoice:
    """The chosen crossing and what was rejected or left ambiguous."""

    value: float
    #: crossings where the branch really changes sign (including the chosen one)
    n_real: int
    #: crossings rejected as a lone noisy sample (no lasting sign change)
    n_noise: int
    #: x of the other real crossings (empty when the choice is unambiguous)
    others: tuple[float, ...]
    #: every crossing was noise-like; the steepest single step was used
    fell_back: bool = False
    #: field (x) distance between readings at the chosen crossing (0: read exactly on it)
    spacing: float = float("nan")


def robust_crossing(
    x: NDArray[np.float64], y: NDArray[np.float64], target_y: float = 0.0
) -> CrossingChoice:
    """The crossing of ``y`` through ``target_y`` that is a lasting sign change.

    ``x`` is the (sorted-or-sweep-ordered) abscissa. A crossing counts when the
    median of the ``win`` points before it and of the ``win`` points after it lie
    on opposite sides of ``target_y``. Among those, the one with the steepest
    single step wins (as before: a clean branch is unchanged). Returns NaN when the
    branch never crosses.
    """
    found = crossings(x, y, target_y)
    if not found:
        return CrossingChoice(float("nan"), 0, 0, ())
    dy = y - target_y
    win = 3
    real: list[tuple[float, float, int, int]] = []
    for xc, slope, i0, i1 in found:
        left = dy[max(0, i0 - win + 1) : i0 + 1]
        right = dy[i1 : i1 + win]
        left, right = left[np.isfinite(left)], right[np.isfinite(right)]
        if left.size == 0 or right.size == 0:
            continue
        if np.median(left) * np.median(right) >= 0:
            continue  # the sign comes straight back: a spike, not a switching
        real.append((xc, slope, i0, i1))
    n_noise = len(found) - len(real)
    if not real:
        steepest = max(found, key=lambda c: c[1])
        return CrossingChoice(
            steepest[0], 0, n_noise, (), fell_back=True, spacing=_gap(x, steepest[2], steepest[3])
        )
    best = max(range(len(real)), key=lambda k: real[k][1])
    others = tuple(real[k][0] for k in range(len(real)) if k != best)
    return CrossingChoice(
        real[best][0], len(real), n_noise, others, spacing=_gap(x, real[best][2], real[best][3])
    )


def crossing_notes(branch: str, pick: CrossingChoice) -> list[str]:
    """Plain-language notes for a branch's crossing choice (empty when it was clean)."""
    notes: list[str] = []
    if pick.fell_back:
        notes.append(
            f"The {branch} branch crosses M=0 only as isolated noisy samples (no lasting sign change); "  # noqa: E501
            "its coercivity is the steepest of them and not reliable."
        )
        return notes
    if pick.n_noise:
        notes.append(f"{pick.n_noise} single-sample M=0 crossing(s) on the {branch} branch were ignored as noise.")  # noqa: E501
    if pick.n_real > 1:
        where = ", ".join(f"{v:.4g}" for v in pick.others)
        notes.append(
            f"The {branch} branch crosses M=0 {pick.n_real} times (also at {where}); "
            f"the steepest, at {pick.value:.4g}, was used: check the loop."
        )
    return notes
