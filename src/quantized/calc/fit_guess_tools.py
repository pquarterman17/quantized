"""Shared machinery for data-driven initial guesses (Origin built-in models).

Pure calc layer. Most Origin built-ins are *separable*: for fixed values of a
few nonlinear parameters (centre, width, time constant, ...) the model is
linear in the rest (offset ``y0``, amplitude/area ``A``, asymptotes ``A1/A2``).
:func:`varpro` exploits that — the classic variable-projection idea (Golub &
Pereyra, SIAM J. Numer. Anal. 10, 413 (1973)): scan a coarse grid of the
nonlinear parameters, solve the linear ones exactly by least squares at each
grid point, keep the best, then polish the nonlinear ones with a short
Nelder-Mead. The result is a guess that already sits in the right basin, which
is what the bounded Nelder-Mead engine in ``calc.fitting`` needs to converge.

The guess runs on at most :data:`MAX_GUESS_POINTS` x-sorted points (an even
subsample) so it stays cheap on 10k-point scans; the real fit uses every point.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Iterable, Sequence

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import minimize

__all__ = [
    "MAX_GUESS_POINTS",
    "Design",
    "Offset",
    "PeakEstimate",
    "geomspace_around",
    "merge_repeated_x",
    "peak_estimate",
    "prepare",
    "varpro",
]

MAX_GUESS_POINTS = 1000
_EPS = float(np.finfo(float).eps)

FloatArray = NDArray[np.float64]
# theta (free nonlinear parameters) -> design matrix (n, k), or None if the
# point is outside the model's domain.
Design = Callable[[FloatArray], FloatArray | None]
# theta -> the part of the model that does not scale with the linear coefficients
# (subtracted from y before the linear solve); None means there is none.
Offset = Callable[[FloatArray], FloatArray]


def prepare(x: FloatArray, y: FloatArray) -> tuple[FloatArray, FloatArray]:
    """Finite, x-sorted, evenly subsampled (<= MAX_GUESS_POINTS) copies of x, y."""
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    ok = np.isfinite(xv) & np.isfinite(yv)
    xv, yv = xv[ok], yv[ok]
    order = np.argsort(xv, kind="stable")
    xv, yv = xv[order], yv[order]
    if xv.size > MAX_GUESS_POINTS:
        idx = np.unique(np.linspace(0, xv.size - 1, MAX_GUESS_POINTS).round().astype(int))
        xv, yv = xv[idx], yv[idx]
    return np.asarray(xv, dtype=float), np.asarray(yv, dtype=float)


def merge_repeated_x(x: FloatArray, y: FloatArray) -> tuple[FloatArray, FloatArray]:
    """Sorted ``x, y`` with readings at nearly the same x averaged, for a start that reads a
    slope between neighbours: the up and down sweeps of a loop put two branches a hair apart
    in x, and the slope between them says nothing about either.

    A gap separates repeated readings when both the three gaps before it and the three after it
    hold one at least four times as wide (at the ends of the data the inner side decides). A
    logarithmic axis, whose gaps only grow, keeps its points (with under five a decade the
    lowest few are averaged), and evenly spaced data come back unchanged."""
    gap = np.diff(x)
    if gap.size < 3:
        return x, y
    wide = np.pad(gap, 3, constant_values=math.inf)
    before, after = (np.lib.stride_tricks.sliding_window_view(v, 3).max(axis=1)
                     for v in (wide[:-4], wide[4:]))
    near = np.minimum(before, after)
    same = np.isfinite(near) & (gap < 0.25 * near)
    if not same.any():
        return x, y
    group = np.concatenate([[0], np.cumsum(~same)])
    count = np.bincount(group)
    return (np.asarray(np.bincount(group, x) / count, dtype=float),
            np.asarray(np.bincount(group, y) / count, dtype=float))


def _linear_solve(a: FloatArray, y: FloatArray) -> tuple[FloatArray, float]:
    sol, *_ = np.linalg.lstsq(a, y, rcond=None)
    coef = np.asarray(sol, dtype=float)
    resid = np.asarray(y - a @ coef, dtype=float)
    return coef, float(np.sum(resid**2))


def _ssr(
    design: Design, theta: FloatArray, y: FloatArray, offset: Offset | None = None,
) -> tuple[FloatArray | None, float]:
    solve = getattr(design, "solve", None)
    if solve is not None:
        # A fused closed-form scorer (InvsPoly, fit_guess_invspoly): its caller holds the
        # np.errstate(all="ignore") that the branch below opens per call.
        try:
            coef, ssr = solve(theta)
        except (OverflowError, ZeroDivisionError, ValueError):
            return None, math.inf
        return (coef, ssr) if coef is not None and math.isfinite(ssr) else (None, math.inf)
    with np.errstate(all="ignore"):
        try:
            a = design(theta)
            yy = y if offset is None else y - offset(theta)
        except (OverflowError, ZeroDivisionError, ValueError):  # math.exp/log at a far theta
            return None, math.inf
        if a is None or not np.all(np.isfinite(a)) or not np.all(np.isfinite(yy)):
            return None, math.inf
        try:
            coef, ssr = _linear_solve(a, yy)
        except np.linalg.LinAlgError:
            return None, math.inf
    return (coef, ssr) if math.isfinite(ssr) else (None, math.inf)


def _initial_simplex(theta: FloatArray, points: FloatArray) -> FloatArray:
    """NM start simplex with per-coordinate steps from the grid's own spacing.

    scipy's default steps a zero coordinate by only 2.5e-4, which strands a
    centre that happens to start at x = 0 (a grid quantile of symmetric data).
    """
    steps = np.empty(theta.size)
    for i in range(theta.size):
        vals = np.unique(points[:, i])
        if vals.size > 1:
            steps[i] = float(np.min(np.diff(vals)))
        else:
            steps[i] = 0.05 * abs(float(theta[i])) or 0.1
    simplex = np.tile(theta, (theta.size + 1, 1))
    for i in range(theta.size):
        simplex[i + 1, i] += steps[i]
    return np.asarray(simplex, dtype=float)


# A Nelder-Mead run whose best residual improved by less than this (relative) over ``stall``
# iterations in a row has converged for the purpose of choosing a start.
STALL_TOL = 1e-9


def _stall_guard(
    score: Callable[[FloatArray], tuple[FloatArray | None, float]], stall: int
) -> tuple[Callable[[FloatArray], float], Callable[[FloatArray], None] | None]:
    """The Nelder-Mead objective and, when ``stall`` > 0, a callback that stops a stalled run."""
    best = [math.inf]  # lowest residual seen
    mark = [math.inf]  # lowest residual at the last iteration that counted as an improvement
    idle = [0]

    def objective(t: FloatArray) -> float:
        ssr = score(np.asarray(t, dtype=float))[1]
        best[0] = min(best[0], ssr)
        return ssr

    if stall <= 0:
        return objective, None

    def callback(_xk: FloatArray) -> None:
        if best[0] < mark[0] * (1.0 - STALL_TOL):
            mark[0], idle[0] = best[0], 0
            return
        idle[0] += 1
        if idle[0] >= stall:
            raise StopIteration

    return objective, callback


def varpro(
    design: Design,
    y: FloatArray,
    grid: Iterable[Sequence[float]],
    *,
    refine: bool = True,
    max_iter: int = 400,
    accept: Callable[[FloatArray], bool] | None = None,
    offset: Offset | None = None,
    starts: int = 1,
    distinct: Callable[[FloatArray], bool] | None = None,
    good_enough: float | None = None,
    stall: int = 0,
) -> tuple[FloatArray, FloatArray] | None:
    """Best ``(theta, linear_coefs)`` over ``grid``, optionally NM-polished.

    ``accept(coefs)`` may veto a solution (scored as +inf), e.g. a pseudo-Voigt
    whose Lorentzian and Gaussian areas have opposite signs. Returns None when
    no grid point gives an acceptable finite fit (e.g. every candidate lies
    outside the model's domain), so callers can fall back to defaults.
    ``offset(theta)`` is the model's value with every linear coefficient zero
    (a term with no free coefficient); it is subtracted from ``y`` first.
    ``starts`` > 1 polishes that many of the best grid points (each polish is
    run twice, the second time as a Nelder-Mead restart that escapes a stalled
    simplex) and keeps the lowest residual: a coarse grid often ranks a
    wrong basin first for a shape with correlated nonlinear parameters.
    ``distinct(theta)`` marks grid points of a structurally different kind of
    solution (e.g. two poles kept apart); the best ``starts`` of those are
    polished too, because a near-tied pair of poles scores best on the grid
    yet is the wrong basin.
    ``good_enough`` is a residual (sum of squares) at the data's own noise floor: once a polished
    start reaches it, the remaining starts are skipped (the first start is always polished), as
    no other basin can fit meaningfully better. None polishes every start.
    ``stall`` > 0 ends a Nelder-Mead run once that many iterations in a row improved its best
    residual by less than ``STALL_TOL`` (relative): a run on a flat valley otherwise spends all
    ``max_iter`` iterations moving the residual by one part in 1e12. 0 runs to the usual
    tolerances.
    """

    def score(theta: FloatArray) -> tuple[FloatArray | None, float]:
        coef, ssr = _ssr(design, theta, y, offset)
        if coef is None or (accept is not None and not accept(coef)):
            return None, math.inf
        return coef, ssr

    points = np.asarray([np.asarray(c, dtype=float) for c in grid], dtype=float)
    scored: list[tuple[float, int]] = []
    for k, theta in enumerate(points):
        coef, ssr = score(theta)
        if coef is not None:
            scored.append((ssr, k))
    if not scored:
        return None
    scored.sort()
    best, k0 = scored[0]
    best_theta, best_coef = points[k0], score(points[k0])[0]
    if best_coef is None:
        return None
    if refine and best_theta.size:
        picks = [k for _, k in scored[: max(1, starts)]]
        if distinct is not None:
            apart = [k for _, k in scored if distinct(points[k]) and k not in picks]
            picks += apart[: max(1, starts)]
        for k in picks:
            theta = points[k]
            for _pass in range(2 if starts > 1 else 1):
                objective, callback = _stall_guard(score, stall)
                res = minimize(
                    objective,
                    theta, method="Nelder-Mead", callback=callback,
                    options={"maxiter": max_iter, "xatol": 1e-10,
                             "fatol": 1e-14 * max(best, _EPS),
                             "initial_simplex": _initial_simplex(theta, points)},
                )
                theta = np.asarray(res.x, dtype=float)
            coef, ssr = score(theta)
            if coef is not None and ssr <= best:
                best, best_theta, best_coef = ssr, theta, coef
            if good_enough is not None and best <= good_enough:
                break
    return best_theta, best_coef


def noise_floor_ssr(x: FloatArray, y: FloatArray, slack: float = 1.15) -> float | None:
    """The residual a fit of ``y`` against ``x`` cannot beat by much: ``slack * n * sigma^2``, with
    sigma read from the second differences (robust: a smooth signal drops out of them, and the MAD
    ignores a spike), None below 8 points. A p-parameter fit leaves about ``(n - p) sigma^2``."""
    if x.size < 8:
        return None
    d2 = np.diff(y[np.argsort(x, kind="stable")], n=2)
    mad = float(np.median(np.abs(d2 - np.median(d2))))
    sigma = 1.4826 * mad / math.sqrt(6.0)  # var(second difference of white noise) = 6 sigma^2
    return slack * x.size * sigma**2 if sigma > 0 else None


def geomspace_around(centre: float, factor: float, num: int) -> FloatArray:
    """``num`` log-spaced values from ``centre/factor`` to ``centre*factor``."""
    c = max(abs(centre), _EPS)
    return np.asarray(np.geomspace(c / factor, c * factor, num), dtype=float)


class PeakEstimate:
    """Coarse single-peak descriptors from x-sorted data.

    ``height`` is the signed excursion from the edge baseline (negative for a
    dip); ``fwhm`` comes from the half-maximum
    crossings walked outward from the extremum on a lightly smoothed copy.
    """

    def __init__(self, xc: float, fwhm: float, height: float, baseline: float,
                 left: float, right: float) -> None:
        self.xc, self.fwhm, self.height, self.baseline = xc, fwhm, height, baseline
        self.left, self.right = left, right  # half-max crossing x positions


def _smooth(y: FloatArray) -> FloatArray:
    win = max(1, y.size // 50)
    if win < 2:
        return y
    kernel = np.ones(win) / win
    pad = np.pad(y, (win // 2, win - 1 - win // 2), mode="edge")
    return np.asarray(np.convolve(pad, kernel, mode="valid"), dtype=float)


def peak_estimate(x: FloatArray, y: FloatArray) -> PeakEstimate:
    """Locate the dominant peak (or dip) of x-sorted data. Needs >= 3 points."""
    ys = _smooth(y)
    tail = max(1, x.size // 10)
    baseline = float(np.median(np.concatenate([ys[:tail], ys[-tail:]])))
    dev = ys - baseline
    sign = 1.0 if dev.max() >= -dev.min() else -1.0
    pk = int(np.argmax(sign * dev))
    height = float(dev[pk])
    half = abs(height) / 2
    i = pk
    while i > 0 and sign * dev[i] > half:
        i -= 1
    j = pk
    while j < x.size - 1 and sign * dev[j] > half:
        j += 1
    left = _cross(x, sign * dev, i, i + 1, half) if i < pk else float(x[0])
    right = _cross(x, sign * dev, j - 1, j, half) if j > pk else float(x[-1])
    span = float(x[-1] - x[0])
    fwhm = right - left
    if not math.isfinite(fwhm) or fwhm <= 0:
        fwhm = span / 10 if span > 0 else 1.0
    return PeakEstimate(float(x[pk]), fwhm, height, baseline, left, right)


def _cross(x: FloatArray, d: FloatArray, a: int, b: int, level: float) -> float:
    """Linear interpolation of where d crosses ``level`` between indices a, b."""
    da, db = float(d[a]), float(d[b])
    if da == db:
        return float(x[a])
    t = (level - da) / (db - da)
    return float(x[a] + t * (x[b] - x[a]))
