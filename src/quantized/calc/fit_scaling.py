"""Units the least-squares solvers work in (BUG-047, docs/fit_scaling_design.md).

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. The simplex's tolerances and first steps are absolute
(``xatol`` 1e-10, a zero start steps by 0.00025), so data far from order 1 are
solved in ``u = p / unit`` with the cost multiplied by ``gain**2``. Every factor is
an exact power of two, and the model is always evaluated on the caller's own x and
parameters. Data of ordinary size get factors of 1: the same solve, bit for bit.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from .fit_metrics import negligible_ss
from .fit_simplex import ZERO_STEP

__all__ = ["Units", "centred_norm", "far_from_zero", "is_ordinary", "r_squared", "solver_units"]

Arr = NDArray[np.float64]
Resid = Callable[[Arr], Arr]

_EPS = float(np.finfo(float).eps)
_ORDINARY_Y = (2.0**-14, 2.0**17)  # rms spreads of y solved exactly as before
_ORDINARY_X = (2.0**-7, 2.0**17)  # ... and largest |x|
_OFFSET = 2.0**13
_FINEST = 2.0**-16  # least unit over start (else xatol is below its float spacing), or start
# over unit (else its first step is below xatol)
_EFFECT = (1e-6, 1e-2)  # usable effect of a trial step, relative to the spread of y


@dataclass(frozen=True)
class Units:
    """``unit`` per parameter and the cost ``gain``; ``scaled`` when any is not 1."""

    unit: Arr
    gain: float = 1.0

    @property
    def scaled(self) -> bool:
        return self.gain != 1.0 or bool(np.any(self.unit != 1.0))

    @property
    def zero_step(self) -> float:
        """First step of a parameter started at 0: its unit, once that has been measured."""
        return 1.0 if self.scaled else ZERO_STEP


def centred_norm(y: Arr, w: Arr) -> float:
    """Norm of ``sqrt(w) (y - mean)``; 0 for data constant to round-off."""
    if not bool(np.any(w > 0)):
        return 0.0
    with np.errstate(all="ignore"):
        ss = float(np.sum(w * (y - np.sum(w * y) / np.sum(w)) ** 2))
    return math.sqrt(ss) if _varies(y, w, ss) else 0.0


def _varies(y: Arr, w: Arr, ss_tot: float) -> bool:
    """Whether ``ss_tot`` (weighted, about the mean) is more than the round-off of ``y``."""
    try:
        return ss_tot > negligible_ss(np.sqrt(w) * y)
    except OverflowError:  # y beyond 1e154: no sum of squares exists
        return False


def r_squared(ss_res: float, ss_tot: float, y: Arr, w: Arr) -> float:
    """``1 - ss_res / ss_tot``; ``eps`` stands in for an ``ss_tot`` that is only the
    round-off of constant data, not for one that is merely small."""
    small = ss_tot < _EPS and _varies(y, w, ss_tot)
    return 1 - ss_res / (ss_tot if small else max(ss_tot, _EPS))


def far_from_zero(x: Arr) -> bool:
    """x (timestamps) is more than 2^13 of its own spans from zero; a single point, more
    than 2^13."""
    x = x[np.isfinite(x)]
    return bool(x.size and float(np.max(np.abs(x))) > _OFFSET * (float(np.ptp(x)) or 1.0))


def _size(y: Arr, w: Arr) -> float:
    """The spread of ``y``, or the size of constant data."""
    return centred_norm(y, w) or math.sqrt(float(np.sum(w * y**2)))


def is_ordinary(x: Arr, y: Arr, w: Arr) -> bool:
    used = w > 0
    if not bool(np.any(used)):
        return True
    n = int(np.count_nonzero(used))
    # Constant data have no spread: small ones count by their size, large ones as they were.
    spread = centred_norm(y[used], np.ones(n)) / math.sqrt(n)
    if spread == 0:
        spread = min(_size(y[used], np.ones(n)) / math.sqrt(n), 1.0)
    reach = float(np.max(np.abs(x[used])))
    return (not 0 < spread < math.inf or _ORDINARY_Y[0] <= spread <= _ORDINARY_Y[1]) and (
        not 0 < reach < math.inf or _ORDINARY_X[0] <= reach <= _ORDINARY_X[1])


def _power_of_two(v: float) -> float:
    return 2.0 ** min(max(math.floor(math.log2(v)), -500), 500)


def _natural_size(resid: Resid, p: Arr, k: int, lo: float, hi: float, spread: float) -> float:
    """The change of ``p[k]`` that would move the curve by ``spread``, extrapolated from
    a small trial step whose size is found by bisection; 0 when none is usable. From a
    start of 0 it is the change that would take the curve to the data, if they are farther:
    an offset has its whole baseline to cover."""
    r0 = resid(p.copy())  # copies: a model may write to its parameters
    if p[k] == 0:
        spread = max(spread, float(np.linalg.norm(r0)))
    below, above = -400, 400
    e = max(min(math.frexp(p[k])[1] - 10, above - 1), below + 1)  # 1e-3 of the start, or of 1
    while above - below > 1:
        trial = p.copy()
        trial[k] += 2.0**e if p[k] + 2.0**e <= hi else -(2.0**e)
        moved = math.inf
        if lo <= trial[k] <= hi:
            try:
                moved = float(np.linalg.norm(resid(trial.copy()) - r0))
            except (ValueError, ArithmeticError):
                pass  # outside the domain of a strict model: too large a step
        if not moved <= _EFFECT[1] * spread:
            above = e
        elif moved < _EFFECT[0] * spread:
            below = e
        else:
            return 2.0**e * spread / moved
        e = (below + above) // 2
    return 0.0


def solver_units(
    resid: Resid, start: Arr, lower: Arr, upper: Arr, free: Sequence[int],
    data: Sequence[tuple[Arr, Arr, Arr]],
) -> Units:
    """Units for a solve from ``start`` (clipped into its bounds).

    ``resid`` is the weighted residual in the caller's parameters, the data sets
    ``(x, y, w)`` one after another. Ordinary data evaluate nothing and get units
    of 1. Otherwise a parameter's unit is the change that would move the curve by the
    spread of the data, measured at the start: the start itself can be 0 or decades off, and
    is the unit only where no change has a usable effect. A parameter with one bound is
    solved as the logarithm of its distance from it, so that distance sets the unit (2 to 4
    of them: near 1 the logarithm, and the simplex's first step, 5 % of it, are nothing);
    with two bounds the solver's coordinate is a pure number already. Where every
    start is far below what moves the data, none is in the data's units (one alone is just
    a small value): the whole solve then keeps the caller's.
    """
    unit = np.ones(start.size)
    if all(is_ordinary(*d) for d in data):
        return Units(unit)
    spread = math.sqrt(sum(_size(y, w) ** 2 for _, y, w in data))
    n = sum(int(np.count_nonzero(w > 0)) for _, _, w in data)
    if not 0 < spread < math.inf:
        return Units(unit)
    foreign: list[bool] = []
    with np.errstate(all="ignore"):
        for k in free:
            pk, lo, hi = float(start[k]), float(lower[k]), float(upper[k])
            if math.isfinite(lo) and math.isfinite(hi):
                continue
            try:
                size = _natural_size(resid, start, k, lo, hi, spread)
            except (ValueError, ArithmeticError):  # undefined at the start itself
                size = 0.0
            room = min(pk - lo, hi - pk)
            own = room if math.isfinite(room) else abs(pk)
            if own > 0 and size > 0:
                foreign.append(own < _FINEST * size)
            if not (math.isfinite(room) and room > 0):
                own = max(size or own, _FINEST * own)
            elif own > 0:
                own /= 2
            unit[k] = _power_of_two(own) if 0 < own < math.inf else 1.0
    if foreign and all(foreign):
        return Units(np.ones(start.size))
    return Units(unit, _power_of_two(math.sqrt(n) / spread))
