"""Where DREAM's chains start when a magnetic angle is free.

Pure calc layer, used by :mod:`quantized.calc.refl_dream`. The intensities are even in an
angle about 0 and about 180 degrees, so the slope of chi-squared with respect to it vanishes
there, and each orientation is a narrow peak behind a very high barrier. A start ball about
one orientation (which is also where a least-squares fit can stop) need never propose a
point inside another peak: the chains then agree with each other on the wrong one.

So the other orientations of the free angles (mirrored ``-a``, antiparallel ``a + 180``,
mirrored antiparallel ``180 - a``, in every combination) are tried first, each with a short
least-squares polish, and the chains are dealt out in proportion to ``exp(-chi2/2)`` at what
each polish finds. Screening matters as much as seeding: a chain put in a hopeless peak
cannot leave it either, and would sit in the posterior as if it belonged there.

Twins (two points that predict the same data: a stack and its mirror image, a negative
moment and its reverse) are found by comparing the predictions, never assumed from the
names, bounds or ties. One of each set is kept, the fit's own or else the nearest to it, so
that one table does not hold two mirror images whose median describes neither; the ones left out
are named in the result (``refl_domain.sign_notes``, :func:`equivalent_notes`). A point the
polish found is used as it is: changing one angle of it would be another model.

Only the starting population changes, so DREAM's stationary distribution does not. With no
free magnetic angle, when the fit's own orientation is the only one with any weight, or when
nothing found comes near to fitting, the
given population is returned as it is and nothing is drawn from the random stream, so the
run is draw for draw what it would be without this module.

Limits: past ``MAX_ORIENTATIONS`` combinations only one angle, or all together, is changed;
and only the ``MAX_POLISH`` best-looking distinct starts are polished.
"""

from __future__ import annotations

import itertools
import math
import re
from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import least_squares

from quantized.calc.refl_fit_verdict import chi2_limit
from quantized.calc.refl_model import ReflParams

__all__ = ["MAX_ORIENTATIONS", "MAX_POLISH", "POLISH_EVALUATIONS", "equivalent_notes",
           "screening_cost", "seed_orientations"]

_ANGLE = re.compile(r"^(?:S[0-9]+\.)?(?:(?:B\.)?L(?:0|[1-9][0-9]*)\.mangle|mix\.moment_angle)$",
                    re.ASCII)
_MOMENT = re.compile(r"^(?:S[0-9]+\.)?(?:(?:B\.)?L(?:0|[1-9][0-9]*)\.msld|mix\.moment_scale)$",
                     re.ASCII)
#: (sign, offset in degrees) of each copy of an angle ``a``: ``sign * a + offset``.
_COPIES = ((1.0, 0.0), (-1.0, 0.0), (1.0, 180.0), (-1.0, 180.0))
#: Most combinations of copies tried; past it, one angle (or all at once) is changed.
MAX_ORIENTATIONS = 64
#: Distinct starts polished besides the fit's own.
MAX_POLISH = 16
#: Least-squares evaluations allowed per polish.
POLISH_EVALUATIONS = 30
#: Degrees an angle is moved off the fit before polishing: at 0 and 180 the slope is zero.
_NUDGE = 10.0
#: Sum of squared differences of the weighted residuals below which two points predict the
#: same data.
_TWIN = 1e-2
#: A moved chain's offset in an angle, as a fraction of its offset in the given ball. That
#: ball is up to 0.1 of the bounds wide where the slope vanishes: kept, it would straddle 0
#: or 180 and climb into the twin on the other side.
_TIGHT = 0.1
#: Chains move only when the best solution found has a reduced chi-squared no larger than
#: this (error bars about three times too small). Past it the screen has found nothing that
#: fits, and dealing every chain into its least bad peak would take away the wider ball's
#: chance of finding something better.
_TRUSTED = 10.0

Residuals = Callable[[NDArray[np.float64]], NDArray[np.float64]]
Jacobian = Callable[[NDArray[np.float64]], "NDArray[np.float64] | None"]
Found = tuple[NDArray[np.float64], NDArray[np.float64]]  # a point and its residuals


def _wrap(a: float) -> float:
    """``a`` in (-180, 180]."""
    return 180.0 - (180.0 - a) % 360.0


def _into(a: float, lo: float, hi: float) -> float | None:
    """``a`` moved by whole turns into [lo, hi], or None when no turn of it lies there."""
    out = a + 360.0 * math.ceil((lo - a) / 360.0)
    return out if out <= hi else None


def _columns(params: ReflParams, pattern: re.Pattern[str]) -> list[int]:
    """The positions in the free vector of the parameters ``pattern`` names."""
    return [k for k, i in enumerate(params.free) if pattern.match(params.names[i])]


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
    """An upper bound on the model evaluations :func:`seed_orientations` makes, a derivative
    counted as the finite differences it would otherwise be."""
    n_angles = len(_columns(params, _ANGLE))
    if not n_angles:
        return 0
    starts = len(_combinations([len(_COPIES)] * n_angles))
    polished = 1 + min(MAX_POLISH, starts)
    # per starting point: itself, its mirror image, and its copy at the best draw
    # (:func:`equivalent_notes`); per polish: trials and derivatives
    return 3 * (starts + 1) + polished * POLISH_EVALUATIONS * (params.x0().size + 2)


def _polish(residuals: Residuals, jacobian: Jacobian, x: NDArray[np.float64]) -> Found:
    """A short bounded least squares from ``x``."""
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
    except (ValueError, np.linalg.LinAlgError):  # a model that is not finite there
        return x, residuals(x)
    point = np.asarray(fit.x, dtype=float)
    return point, np.asarray(fit.fun, dtype=float)


def _chi2(r: NDArray[np.float64]) -> float:
    total = float(np.sum(r ** 2))
    return total if math.isfinite(total) else math.inf


def _twins(a: NDArray[np.float64], b: NDArray[np.float64]) -> bool:
    return bool(np.sum((a - b) ** 2) < _TWIN)


def _shares(chi2: NDArray[np.float64], n: int) -> NDArray[np.int64]:
    """``n`` chains dealt out in proportion to ``exp(-chi2/2)`` (largest remainder)."""
    good = np.where(np.isfinite(chi2), chi2, np.inf)
    weight = np.exp(-0.5 * (good - good.min()))
    exact = n * weight / weight.sum()
    counts = np.floor(exact).astype(np.int64)
    for k in np.argsort(counts - exact, kind="stable")[: n - int(counts.sum())]:
        counts[k] += 1
    return np.asarray(counts, dtype=np.int64)


class _Angles:
    """The free angles of a problem, in degrees."""

    def __init__(self, params: ReflParams, x0: NDArray[np.float64]) -> None:
        self.columns = _columns(params, _ANGLE)
        self.moments = _columns(params, _MOMENT)
        self.low = np.asarray(params.lo, dtype=float)
        self.span = np.asarray(params.span, dtype=float)
        self.x0 = x0

    def degrees(self, x: NDArray[np.float64], k: int) -> float:
        return float(self.low[k] + x[k] * self.span[k])

    def put(self, x: NDArray[np.float64], k: int, a: float) -> bool:
        """Set column ``k`` of ``x`` to ``a`` degrees; False when the bounds do not allow it."""
        moved = _into(a, float(self.low[k]), float(self.low[k] + self.span[k]))
        if moved is None:
            return False
        x[k] = min(max((moved - self.low[k]) / self.span[k], 0.0), 1.0)
        return True

    def distance(self, x: NDArray[np.float64]) -> tuple[int, int, int]:
        """Sorts solutions that predict the same data: fewest moments of another sign than the
        fit's, then nearest its angles, then fewest negative angles."""
        flipped = sum(
            (self.low[k] + x[k] * self.span[k] < 0) != (self.low[k] + self.x0[k] * self.span[k] < 0)
            for k in self.moments)
        away = sum(abs(_wrap(self.degrees(x, k) - self.degrees(self.x0, k)))
                   for k in self.columns)
        negative = sum(_wrap(self.degrees(x, k)) < 0 for k in self.columns)
        return int(flipped), round(away / 2.0), int(negative)

    def starts(self) -> list[NDArray[np.float64]]:
        """The fit moved off 0 and 180, and every copy of that."""
        nudged = {}
        for k in self.columns:
            a = self.degrees(self.x0, k)
            fits = a + _NUDGE <= self.low[k] + self.span[k]
            nudged[k] = a + _NUDGE if fits else a - _NUDGE
        out = []
        for combo in _combinations([len(_COPIES)] * len(self.columns)):
            x = self.x0.copy()
            for k, c in zip(self.columns, combo, strict=True):
                sign, offset = _COPIES[c]
                self.put(x, k, sign * nudged[k] + offset)
            out.append(x)
        return out


def _nearer_twin(angles: _Angles, residuals: Residuals, found: Found) -> Found:
    """``found``, or its mirror image when that predicts the same and sorts first."""
    point, r = found
    mirrored = point.copy()
    if all(angles.put(mirrored, k, -angles.degrees(point, k)) for k in angles.columns):
        if angles.distance(mirrored) < angles.distance(point):
            mirrored_r = residuals(mirrored)
            if _twins(r, mirrored_r):
                return mirrored, mirrored_r
    return found


def _screen(angles: _Angles, residuals: Residuals, jacobian: Jacobian) -> list[Found]:
    """The distinct solutions, the fit's own first."""
    distinct: list[Found] = []
    for x in sorted(angles.starts(), key=angles.distance):  # of two twins the nearer is polished
        r = residuals(x)
        if not any(_twins(r, other) for _, other in distinct):
            distinct.append((x, r))
    distinct.sort(key=lambda f: _chi2(f[1]))
    found: list[Found] = []
    for x in [angles.x0] + [x for x, _ in distinct[:MAX_POLISH]]:
        # a polish can cross to the other side, the fit's own too when it starts on the line
        point, r = _nearer_twin(angles, residuals, _polish(residuals, jacobian, x))
        for n, (other, other_r) in enumerate(found):
            if _twins(r, other_r):
                # a fit's own gives way to a twin only if its polish turned a moment round
                if (n or angles.distance(other)[0]) and angles.distance(point) < angles.distance(
                        other):
                    found[n] = (point, r)
                break
        else:
            found.append((point, r))
    return found


def seed_orientations(params: ReflParams, x0: NDArray[np.float64], pop: NDArray[np.float64],
                      residuals: Residuals, jacobian: Jacobian) -> NDArray[np.float64]:
    """``pop`` (bound-normalised, one chain per row) with chains moved to the other
    orientations that fit; ``pop`` itself when there is nothing to move.

    ``residuals`` and ``jacobian`` are of the free vector. A moved chain keeps its offset
    from ``x0``, narrowed in the angles, about the point its orientation's polish found."""
    if not _columns(params, _ANGLE):
        return pop
    angles = _Angles(params, x0)
    found = _screen(angles, residuals, jacobian)
    chi2 = np.array([_chi2(r) for _, r in found])
    dof = max(found[0][1].size - x0.size, 1)
    if not chi2.min() <= dof * max(_TRUSTED, chi2_limit(dof, 1e-6)):
        return pop
    counts = _shares(chi2, len(pop))
    # The fit's own orientation keeps the ball it was given only while its polish stayed by
    # the fit: one that travelled found somewhere the ball is not.
    home = found[0][0]
    stays = angles.distance(home)[0] == 0 and all(
        abs(_wrap(angles.degrees(home, k) - angles.degrees(x0, k))) < _NUDGE
        for k in angles.columns)
    kept = int(counts[0]) if stays else 0
    if kept == len(pop):
        return pop
    out = pop.copy()
    row = kept
    for n, ((point, _), count) in enumerate(zip(found, counts, strict=True)):
        for j in range(0 if n or not stays else int(count), int(count)):
            offset = pop[row] - x0 if j else np.zeros_like(x0)
            for k in angles.columns:
                # no further than half way to the nearest mirror line, unless it sits on one
                a = angles.degrees(point, k)
                gap = abs(a - 180.0 * round(a / 180.0))
                step = _TIGHT * float(offset[k]) * float(angles.span[k])
                if gap > 0.5:
                    step = min(max(step, -gap / 2.0), gap / 2.0)
                offset[k] = step / angles.span[k]
            moved = 1.0 - np.abs(1.0 - np.abs(point + offset))  # reflect once off each bound
            out[row] = np.clip(moved, 0.0, 1.0)
            row += 1
    return out


def equivalent_notes(params: ReflParams, x: NDArray[np.float64], r: NDArray[np.float64],
                     residuals: Residuals) -> list[str]:
    """A warning when an antiparallel copy of some angles predicts the same data as ``x`` (whose
    residuals are ``r``), else nothing.

    Spin-flip channels alone depend on the size of ``sin(angle)``, so 30 and 150 degrees are one
    prediction. The run shows one of such a set, so the others have to be named. Negated angles
    are another matter, which ``calc.refl_domain.sign_notes`` reports; a copy that differs from
    ``x`` only by signs, or by less than a degree (180 - a near 90), is not listed here."""
    angles = _Angles(params, x)
    if not angles.columns:
        return []
    here = [angles.degrees(x, k) for k in angles.columns]
    same: list[tuple[int, str]] = []  # sign changes, then the values
    for combo in _combinations([len(_COPIES)] * len(here)):
        there = [_COPIES[c][0] * a + _COPIES[c][1] for a, c in zip(here, combo, strict=True)]
        if all(min(abs(_wrap(b - a)), abs(_wrap(b + a))) < 1.0
               for a, b in zip(here, there, strict=True)):
            continue
        copy = x.copy()
        if not all([angles.put(copy, k, b) for k, b in zip(angles.columns, there, strict=True)]):
            continue
        if _twins(r, residuals(copy)):
            flips = sum(_wrap(a) * _wrap(b) < 0 for a, b in zip(here, there, strict=True))
            same.append((flips, ", ".join(
                f"{params.names[params.free[k]]} = {angles.degrees(copy, k):.4g}"
                for k in angles.columns)))
    if not same:
        return []
    values = min(same, key=lambda found: found[0])[1]
    return [f"the orientation is not determined: {values} (degrees) predicts the same data as the "
            "best draw, and the table may show only one of the two. Bound the angle to the one "
            "you expect, or add a channel that tells them apart"]
