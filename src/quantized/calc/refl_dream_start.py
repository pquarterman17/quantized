"""Where DREAM's chains start when a magnetic angle is free.

Pure calc layer, used by :mod:`quantized.calc.refl_dream`. The intensities are even in an
angle about 0 and about 180 degrees, so the slope of chi-squared with respect to it vanishes
there, and each orientation is a narrow peak behind a very high barrier. A start ball about
one orientation (which is also where a least-squares fit can stop) need never propose a
point inside another peak: the chains then agree with each other on the wrong one.

So the other orientations of the fitted angles (mirrored ``-a``, antiparallel ``a + 180``,
mirrored antiparallel ``180 - a``) are tried first, each with a short least-squares polish,
and the chains are dealt out in proportion to ``exp(-chi2/2)`` at what each polish finds.
Screening matters as much as seeding: a chain put in a hopeless peak cannot leave it
either, and would sit in the posterior as if it belonged there.

Only the starting population changes, so DREAM's stationary distribution does not. With no
free magnetic angle, or when the fit's own orientation is the only one with any weight, the
given population is returned as it is and nothing is drawn from the random stream, so the
run is draw for draw what it would be without this module.

Exact twins are never tried. Where the data cannot tell the overall sign of a stack's angles
(no fixed tilted angle in it; ``calc.refl_domain``), negating all of them is the same
solution, and two mirror images in one table have a median and intervals that describe
neither: the first free angle of such a stack is kept on the side of the field the fit is
on. In the same way there is no antiparallel copy of an angle whose moment (``msld``, or a
domain's ``moment_scale``) is free to go negative.
"""

from __future__ import annotations

import itertools
import math
import re
from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

from quantized.calc.refl_domain import angle_units
from quantized.calc.refl_model import ReflParams

__all__ = ["MAX_ORIENTATIONS", "POLISH_EVALUATIONS", "screening_cost", "seed_orientations"]

_ANGLE = re.compile(r"^(?:S[0-9]+\.)?(?:(?:B\.)?L(?:0|[1-9][0-9]*)\.mangle|mix\.moment_angle)$",
                    re.ASCII)
#: (sign, offset in degrees) of each copy of an angle ``a``: ``sign * a + offset``.
_KEEP, _MIRROR, _ANTI, _ANTI_MIRROR = (1.0, 0.0), (-1.0, 0.0), (1.0, 180.0), (-1.0, 180.0)
#: Most combinations of copies tried; past it, one angle (or all at once) is changed.
MAX_ORIENTATIONS = 64
#: Least-squares evaluations allowed per polish.
POLISH_EVALUATIONS = 30
#: Degrees an angle is moved off the fit before polishing: at 0 and 180 the slope is zero.
_NUDGE = 10.0
#: Two polished points whose angles all agree within this many degrees are one orientation.
_SAME = 2.0
#: A moved chain's offset in an angle, as a fraction of its offset in the given ball. That
#: ball is up to 0.1 of the bounds wide where the slope vanishes: kept, it would straddle 0
#: or 180 and climb into the twin on the other side.
_TIGHT = 0.1

Residuals = Callable[[NDArray[np.float64]], NDArray[np.float64]]
Jacobian = Callable[[NDArray[np.float64]], "NDArray[np.float64] | None"]


def _wrap(a: float) -> float:
    """``a`` in (-180, 180]."""
    return 180.0 - (180.0 - a) % 360.0


def _into(a: float, lo: float, hi: float) -> float | None:
    """``a`` moved by whole turns into [lo, hi], or None when no turn of it lies there."""
    out = a + 360.0 * math.ceil((lo - a) / 360.0)
    return out if out <= hi else None


def _signed_moment(params: ReflParams, angle: str) -> bool:
    """Is the moment this angle turns free to be negative?"""
    tail = ("angle", "scale") if angle.endswith("mix.moment_angle") else ("mangle", "msld")
    i = params.index.get(angle[: -len(tail[0])] + tail[1])
    if i is None:
        return False
    root = params.root[i]
    return root in params.free and float(params.lo[params.free.index(root)]) < 0.0


def _angles(params: ReflParams) -> list[int]:
    """The columns (positions in the free vector) that are magnetic angles."""
    return [k for k, i in enumerate(params.free) if _ANGLE.match(params.names[i])]


def _choices(params: ReflParams, x0: NDArray[np.float64]
             ) -> list[tuple[int, bool, list[tuple[float, float]]]]:
    """``(column, keep on the fit's side, copies)`` for every free magnetic angle."""
    v = params.full(x0)
    units = angle_units(params)
    out = []
    led: set[int] = set()
    for k in _angles(params):
        i = params.free[k]
        # a later data set's own domain angle is in no unit: its sign is taken as told
        unit = next((n for n, u in enumerate(units) if any(m == i for m, _ in u)), None)
        first = False
        if unit is not None and unit not in led:
            led.add(unit)
            first = all(params.root[m] in params.free or float(v[params.root[m]]) % 180.0 == 0.0
                        for m, _ in units[unit])
        copies = [_KEEP, _ANTI_MIRROR] if first else [_KEEP, _MIRROR, _ANTI, _ANTI_MIRROR]
        if _signed_moment(params, params.names[i]):
            copies = [c for c in copies if c[1] == 0.0]
        out.append((k, first, copies))
    return out


def _combinations(sizes: list[int]) -> list[tuple[int, ...]]:
    """Which copy of each angle to try; all of them when there are few enough."""
    if math.prod(sizes) <= MAX_ORIENTATIONS:
        return list(itertools.product(*[range(s) for s in sizes]))
    n = len(sizes)
    out = [(0,) * n]
    out += [(0,) * j + (c,) + (0,) * (n - j - 1) for j, s in enumerate(sizes) for c in range(1, s)]
    out += [tuple(min(c, s - 1) for s in sizes) for c in range(1, max(sizes))]
    return out


def screening_cost(params: ReflParams) -> int:
    """An upper bound on the model evaluations :func:`seed_orientations` makes."""
    sizes = [4] * len(_angles(params))
    if not sizes:
        return 0
    return (len(_combinations(sizes)) + 1) * (POLISH_EVALUATIONS * (1 + params.x0().size) + 1)


def _polish(residuals: Residuals, jacobian: Jacobian, x: NDArray[np.float64]
            ) -> tuple[NDArray[np.float64], float]:
    """A short bounded least squares from ``x``: ``(point, chi2)``."""
    def jac(z: NDArray[np.float64]) -> NDArray[np.float64]:
        exact = jacobian(z)
        if exact is not None:
            return exact
        r0 = residuals(z)
        out = np.empty((r0.size, z.size))
        for k in range(z.size):
            h = 1e-6 if z[k] + 1e-6 <= 1.0 else -1e-6
            moved = z.copy()
            moved[k] += h
            out[:, k] = (residuals(moved) - r0) / h
        return out

    try:
        fit = least_squares(residuals, x, jac=jac, bounds=(0.0, 1.0),
                            max_nfev=POLISH_EVALUATIONS)
        return np.asarray(fit.x, dtype=float), float(2.0 * fit.cost)
    except (ValueError, np.linalg.LinAlgError):  # a model that is not finite there
        return x, float(np.sum(residuals(x) ** 2))


def _shares(chi2: NDArray[np.float64], n: int) -> NDArray[np.int64]:
    """``n`` chains dealt out in proportion to ``exp(-chi2/2)`` (largest remainder)."""
    good = np.where(np.isfinite(chi2), chi2, np.inf)
    weight = np.exp(-0.5 * (good - good.min()))
    exact = n * weight / weight.sum()
    counts = np.floor(exact).astype(np.int64)
    for k in np.argsort(counts - exact, kind="stable")[: n - int(counts.sum())]:
        counts[k] += 1
    return np.asarray(counts, dtype=np.int64)


def seed_orientations(params: ReflParams, x0: NDArray[np.float64], pop: NDArray[np.float64],
                      residuals: Residuals, jacobian: Jacobian) -> NDArray[np.float64]:
    """``pop`` (bound-normalised, one chain per row) with chains moved to the other
    orientations that fit; ``pop`` itself when there is nothing to move.

    ``residuals`` and ``jacobian`` are of the free vector. A moved chain keeps its offset
    from ``x0``, narrowed in the angles, about the point its orientation's polish found."""
    if not _angles(params):
        return pop
    choices = _choices(params, x0)
    span = np.asarray(params.span, dtype=float)
    low = np.asarray(params.lo, dtype=float)

    def degrees(x: NDArray[np.float64], k: int) -> float:
        return float(low[k] + x[k] * span[k])

    side = {k: (-1.0 if _wrap(degrees(x0, k)) < 0.0 else 1.0) for k, first, _ in choices if first}

    def put(x: NDArray[np.float64], k: int, a: float) -> None:
        """Set angle column ``k`` of ``x`` to ``a`` degrees, if the bounds allow it."""
        if k in side:
            a = side[k] * abs(_wrap(a))
        moved = _into(a, float(low[k]), float(low[k] + span[k]))
        if moved is not None:
            x[k] = min(max((moved - low[k]) / span[k], 0.0), 1.0)

    nudged = {}
    for k, _, _ in choices:
        a = degrees(x0, k)
        nudged[k] = a + _NUDGE if a + _NUDGE <= low[k] + span[k] else a - _NUDGE
    starts = [x0]
    for combo in _combinations([len(c) for _, _, c in choices]):
        x = x0.copy()
        for (k, _, copies), c in zip(choices, combo, strict=True):
            sign, offset = copies[c]
            put(x, k, sign * nudged[k] + offset)
        starts.append(x)

    found: list[tuple[NDArray[np.float64], float]] = []  # found[0] is the fit's own
    for start in starts:
        point, chi2 = _polish(residuals, jacobian, start)
        for k in side:  # the polish may have crossed to the twin
            put(point, k, degrees(point, k))
        for n, (other, best) in enumerate(found):
            if all(abs(_wrap(degrees(point, k) - degrees(other, k))) < _SAME
                   for k, _, _ in choices):
                if chi2 < best:
                    found[n] = (point if n else other, chi2)
                break
        else:
            found.append((point, chi2))

    counts = _shares(np.array([c for _, c in found]), len(pop))
    # The fit's own orientation keeps the ball it was given only while its polish stayed by
    # the fit: one that travelled found somewhere the ball is not.
    stays = all(abs(_wrap(degrees(found[0][0], k) - degrees(x0, k))) < _NUDGE
                for k, _, _ in choices)
    kept = int(counts[0]) if stays else 0
    if kept == len(pop):
        return pop
    shrink = np.ones(len(x0))
    shrink[[k for k, _, _ in choices]] = _TIGHT
    out = pop.copy()
    row = kept
    for n, ((point, _), count) in enumerate(zip(found, counts, strict=True)):
        for j in range(0 if n or not stays else int(count), int(count)):
            moved = point + shrink * (pop[row] - x0) if j else point.copy()
            moved = 1.0 - np.abs(1.0 - np.abs(moved))  # reflect once off each bound
            out[row] = np.clip(moved, 0.0, 1.0)
            for k in side:  # an offset wider than the angle would reach the twin
                put(out[row], k, degrees(out[row], k))
            row += 1
    return out
