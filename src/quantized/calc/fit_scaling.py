"""Units the least-squares solvers work in (BUG-047, docs/fit_scaling_design.md).

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. The solvers' tolerances and first steps are absolute,
so data far from order 1 are solved in scaled parameters ``u = p / unit`` with the
cost multiplied by ``gain**2``. Every factor is an exact power of two; on ordinary
data all are 1 and the solve is unchanged bit for bit. The model is always
evaluated on the caller's own x and parameters.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from .fit_metrics import negligible_ss

__all__ = ["Units", "centred_norm", "far_offset", "is_ordinary", "r_squared", "solver_units",
           "varies"]

Arr = NDArray[np.float64]
Resid = Callable[[Arr], Arr]

_EPS = float(np.finfo(float).eps)
_ORDINARY_Y = (2.0**-14, 2.0**17)  # spreads of y solved exactly as before
_ORDINARY_X = (2.0**-7, 2.0**17)  # ... and largest |x|
_OFFSET = 2.0**13  # |x| / span beyond which x is far from zero
_FAR_Y = 2.0**-20  # least such spread where x is far from zero
_START_BAND = (2.0**-10, 2.0**10)  # a start of this size needs no unit
_MIN_MEAN_SQUARE = 2.0**-28  # below it the absolute cost tolerance is too coarse
_EFFECT = (1e-6, 1e-2)  # wanted effect of a probe step, relative to the curve
_PROBES = 12
_ZERO_STEP = 2.0**12  # 1 / 0.00025, the first step of a zero start (fit_simplex)
_FINEST = 2.0**-16  # of the start's size: a finer unit puts xatol under its float spacing
_CLOSE = (1 / 8, 8.0)  # a bounded start this near its unit has too small a logarithm
_FOREIGN = 2.0**14  # starts all this far below their units are not in those of the data
_FAR_BOUND = 2.0**10  # units to the nearest bound beyond which log(p - bound) is too coarse


@dataclass(frozen=True)
class Units:
    """``unit`` per parameter and the cost ``gain``; ``scaled`` when any unit is not 1."""

    unit: Arr
    gain: float

    @property
    def scaled(self) -> bool:
        return bool(np.any(self.unit != 1.0))


def plain_units(n: int, gain: float) -> Units:
    """Every parameter in the caller's units."""
    return Units(np.ones(n), gain)


def _centred(y: Arr, w: Arr) -> Arr:
    return np.asarray(np.sqrt(w) * (y - np.sum(w * y) / np.sum(w)), dtype=float)


def varies(y: Arr, w: Arr, ss_tot: float) -> bool:
    """Whether ``ss_tot`` (weighted, about the mean) is more than the round-off of ``y``."""
    try:
        return ss_tot > negligible_ss(np.sqrt(w) * y)
    except OverflowError:  # y beyond 1e154: no sum of squares exists
        return False


def centred_norm(y: Arr, w: Arr) -> float:
    """Norm of ``sqrt(w) (y - mean)``; 0 for data constant to round-off."""
    if not bool(np.any(w > 0)):
        return 0.0
    ss = float(np.sum(_centred(y, w) ** 2))
    return math.sqrt(ss) if varies(y, w, ss) else 0.0


def r_squared(ss_res: float, ss_tot: float, y: Arr, w: Arr) -> float:
    """``1 - ss_res / ss_tot``. ``eps`` replaces an ``ss_tot`` that is only the
    round-off of constant data, not one that is merely small."""
    small = ss_tot < _EPS and varies(y, w, ss_tot)
    return 1 - ss_res / (ss_tot if small else max(ss_tot, _EPS))


def far_offset(x: Arr, spans: float = _OFFSET) -> bool:
    """x is more than ``spans`` (default 2^13) of its own spans from zero."""
    x = x[np.isfinite(x)]
    span = float(np.ptp(x)) if x.size else 0.0
    return bool(span > 0 and float(np.max(np.abs(x))) > spans * span)


def is_ordinary(x: Arr, y: Arr, w: Arr) -> bool:
    """Whether a data set is of order 1 (design note, section 3)."""
    used = w > 0
    if not bool(np.any(used)):
        return True
    spread = centred_norm(y[used], np.ones(int(used.sum()))) / math.sqrt(int(used.sum()))
    reach = float(np.max(np.abs(x[used])))
    # On x far from zero the solve is limited by the model's own round-off, which no
    # unit helps: it stays as it was unless y needs one.
    far = far_offset(x[used])
    least = _FAR_Y if far else _ORDINARY_Y[0]
    return (not 0 < spread < math.inf or least <= spread <= _ORDINARY_Y[1]) and (
        not 0 < reach < math.inf or _ORDINARY_X[0] <= reach <= _ORDINARY_X[1]
        or far)


def _power_of_two(v: float) -> float:
    return 2.0 ** min(max(math.floor(math.log2(min(v, 1e300))), -500), 500)


def _probe_unit(
    resid: Resid, p: Arr, k: int, lo: float, hi: float,
    r0: Arr, size: float, target: float, guess: float, shape: Callable[[Arr], Arr],
) -> tuple[float, bool] | None:
    """``(unit, linear)``: the change of ``p[k]`` that would move the curve by
    ``target``, from the effect of one small change, and whether the model is linear
    in ``p[k]``. ``None`` when no change has a usable effect. ``shape`` removes from a
    change what does not count towards the target (its mean), unless nothing is left."""

    def change(h: float) -> Arr | float:
        to = p[k] + h if p[k] + h <= hi else p[k] - h
        if not lo <= to <= hi or to == p[k]:
            return math.inf if not lo <= to <= hi else 0.0
        trial = p.copy()
        trial[k] = to
        try:
            with np.errstate(all="ignore"):
                val = np.asarray(resid(trial), dtype=float) - r0
        except (ValueError, ArithmeticError, RuntimeError, TypeError, IndexError):
            return math.inf  # outside the domain of a strict model, however it says so
        return val if bool(np.all(np.isfinite(val))) else math.inf

    def norm(c: Arr | float) -> float:
        return float(np.linalg.norm(c))

    e = round(math.log2(guess)) - 10
    below: int | None = None
    above: int | None = None
    stride = 20
    for _ in range(_PROBES):
        moved = change(2.0**e)
        got = norm(moved)
        if _EFFECT[0] * size <= got <= _EFFECT[1] * size:
            left = norm(shape(np.asarray(moved)))
            if left <= 100 * _EPS * max(size, norm(r0)):  # an offset, to round-off
                left = got
                if p[k] == 0:  # it has a baseline to cover, not only the spread
                    target = max(size, norm(r0))
            unit = 2.0**e * (target / left)
            far = max(abs(float(p[k])), unit) * 4
            line = got * (far / 2.0**e)
            return _power_of_two(unit), abs(norm(change(far)) - line) <= 1e-6 * line
        if got > _EFFECT[1] * size:
            above = e
        else:
            below = e
        if below is not None and above is not None:
            if above - below <= 1:
                return None
            e = (above + below) // 2
        else:
            e += stride if above is None else -stride
            stride *= 2
        if abs(e) > 900:
            return None
    return None


def solver_units(
    resid: Resid,
    start: Arr,
    lower: Arr,
    upper: Arr,
    free: Sequence[int],
    data: Sequence[tuple[Arr, Arr, Arr]],
) -> Units:
    """Units for a solve from ``start`` (clipped into its bounds).

    ``resid`` is the weighted residual in the caller's parameters, the data sets
    ``(x, y, w)`` one after another. Ordinary data evaluate nothing and give units
    of 1.
    """
    unit = np.ones(start.size)
    norms = [centred_norm(y, w) for _, y, w in data]
    n = sum(int(np.count_nonzero(w > 0)) for _, _, w in data)
    q = sum(v * v for v in norms) / max(n, 1)
    if q == 0:  # constant data: their own size
        q = sum(float(np.sum(w * y**2)) for _, y, w in data) / max(n, 1)
    far = any(far_offset(x[w > 0]) for x, _, w in data)
    least = _FAR_Y**2 if far else _MIN_MEAN_SQUARE
    gain = _power_of_two(1 / math.sqrt(q)) if 0 < q < least else 1.0
    plain = plain_units(start.size, gain)
    if all(is_ordinary(*d) for d in data):
        return plain
    band_lo, band_hi = _START_BAND
    boxed = (lower > -math.inf) | (upper < math.inf)
    in_band = (np.abs(start) >= band_lo) & (np.abs(start) <= band_hi)
    kept = boxed & in_band
    probe = list(free)
    if bool(np.all(kept[probe])) or not math.isfinite(q) or not bool(np.all(np.isfinite(start))):
        return plain
    try:
        with np.errstate(all="ignore"):
            r0 = np.asarray(resid(start.copy()), dtype=float)
    except (ValueError, ArithmeticError):
        return plain
    if not bool(np.all(np.isfinite(r0))):
        return plain
    y_all = np.concatenate([np.sqrt(w) * y for _, y, w in data])
    spread = math.hypot(*norms) or float(np.linalg.norm(y_all))
    size = max(float(np.linalg.norm(y_all - r0)), spread)
    if not 0 < size < math.inf or not spread > 0:
        return plain
    roots = [np.sqrt(w) for _, _, w in data]
    cuts = np.cumsum([r.size for r in roots])[:-1]

    def about_mean(c: Arr) -> Arr:
        """What changes the shape of the curves. A slope moves data far from x = 0 mostly
        as a whole, which the intercept takes up: its unit is what tilts them."""
        return np.concatenate([part - r * (float(r @ part) / float(r @ r) if r.any() else 0.0)
                               for part, r in zip(np.split(c, cuts), roots, strict=True)])

    curve = max(float(np.linalg.norm(about_mean(y_all - r0))), spread)  # at the start
    # A parameter behind an amplitude of 0 has no effect at the start. It is measured in a
    # second pass, with every zero start of a linear parameter moved by its unit.
    seen, hidden, foreign = start.copy(), list[int](), list[bool]()
    at = start
    for _ in range(2):
        for k in probe:
            pk, lo, hi = float(start[k]), float(lower[k]), float(upper[k])
            own_unit = _power_of_two(abs(pk)) / 2 if pk != 0 else 1.0
            # A bounded parameter is solved as a logarithm, whose tolerance is relative:
            # it is judged against the curve at the start, so that a wrong amplitude does
            # not shrink the unit of a width. The others need the spread of the data.
            got = _probe_unit(resid, at, k, lo, hi, r0, size,
                              curve if boxed[k] else spread, own_unit, about_mean)
            if got is None:
                if not kept[k]:
                    hidden.append(k)
                continue
            probed, linear = got
            if pk != 0 and linear:
                foreign.append(abs(pk) * _FOREIGN < probed)
            if kept[k]:
                continue
            if pk == 0 and linear and probed <= hi:
                seen[k] = probed
            if pk == 0 or (linear and not boxed[k]):
                # A zero start takes a first step of 0.00025 units: for a parameter the model
                # is linear in, let that be about what moves the curve by its spread.
                unit[k] = (max(probed, _FINEST * own_unit) if pk != 0
                           else probed * (_ZERO_STEP if linear and not boxed[k] else 1.0))
            elif not in_band[k]:
                # The start limits how far the unit may go from 1; it never sets it
                # (design note, section 2).
                unit[k] = max(min(max(probed, min(1.0, own_unit)), max(1.0, own_unit)),
                              0.0 if boxed[k] else _FINEST * own_unit)
            room = min(pk - lo, hi - pk)
            if (at is start and math.isfinite(room)
                    and _CLOSE[0] < room / unit[k] < _CLOSE[1]):
                # Solved as log(room / unit): near 0 the first step, 5 % of it, is nothing.
                # That suits what is still hidden behind an amplitude of 0.
                unit[k] = _power_of_two(room) / _CLOSE[1]
            if math.isfinite(room) and room > _FAR_BOUND * max(float(unit[k]), abs(pk)):
                return plain
        if foreign and all(foreign):
            return plain  # first steps would be below the tolerance: solve as before
        if not hidden or np.array_equal(seen, start):
            break
        try:
            with np.errstate(all="ignore"):
                r0 = np.asarray(resid(seen.copy()), dtype=float)
        except (ValueError, ArithmeticError):
            break
        size = max(float(np.linalg.norm(y_all - r0)), spread)
        if not bool(np.all(np.isfinite(r0))):
            break
        at, probe, hidden = seen, hidden, []
    return Units(unit, gain)
