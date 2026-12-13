"""Generic automatic initial guess for the table-declared Origin functions.

Pure calc layer. Every function declared with ``fit_models_origin_dsl.define``
carries which parameters are linear and a *kind* for each nonlinear one. The
guess scans the nonlinear parameters over candidate values derived from the
data and the kind, solves the linear parameters exactly at each grid point
(variable projection, ``fit_guess_tools.varpro``), and polishes the best.

Kinds (all derived from x-sorted data ``x, y``; span = x range):

=========  ==========================================================
x          a position inside the x range (9 quantiles); x5 uses 5
w4, kp4    coarse width / rate lists (4 values), u3 a 3-value fraction;
           for the many-parameter two-step sigmoids
xe         as ``x`` plus positions just outside the range
xmin       exactly x[0] (a held origin such as ExpAssoc's TD)
xmean      exactly the mean of x (a held centre)
below      positions below x[0] (so x - value > 0)
sh         shifts a with x + a never crossing 0
shpole     sh, plus a pole of 1/(x + a) inside the data
kpole      k, plus a pole of 1/(1 + k x) inside the data (k = -1/position)
w          a positive length scale (span/100 .. 2 span); ws the same of either sign
wpole      w, plus a pole of 1/(x + a) at a data position (a = -position)
k          a rate 1/length of either sign
kp         a positive rate
base       a base b = exp(+-1/length), for b**x
bl         a base in (0, 1)
e          an exponent, either sign
ep         a positive exponent
u          a fraction in (0, 1)
bp         a positive dimensionless number (0.01 .. 1000)
o          an offset inside an exponent
lny        an offset ln(|y|max) + t, for exp(a + ...)
ysc        a y-like scale (0.3 .. 3 times max |y|)
slope      a positive y-per-x slope scale
iy         1/y-like scale
pkx        peak centre estimate (and +- a quarter width)
pkxs       pkx plus centres up to 0.7 widths away (a skewed peak: ECS)
pkw        peak width estimate times 0.3 .. 3
lw         SchulzFlory's log10 width, from the peak width and centre (log10 axis)
c3         small signed shape coefficient; c3w the same over a wider range (ECS, InvsPoly)
pu         a mixing fraction that may leave (0, 1): BiDoseResp's p (steps of opposite sign)
sq         a signed shape number (-5 .. 5, never 0)
b23        a shape exponent above 1 (1.5 .. 5); pm a Pearson VII exponent
per        dominant period times 0.85 .. 1.2
=========  ==========================================================
"""

from __future__ import annotations

import itertools
import math
from collections.abc import Callable

import numpy as np
from numpy.typing import NDArray

from .fit_guess_origin_peak import _dominant_period
from .fit_guess_tools import geomspace_around, noise_floor_ssr, peak_estimate, varpro
from .fit_models_origin_dsl import SPECS, Spec

FloatArray = NDArray[np.float64]
Guess = Callable[[FloatArray, FloatArray], list[float] | None]

_MAX_GRID = 1500
# Kinds that are fixed at one data-derived value and not scanned or polished.
_HELD = ("xmin", "xmean")


def _pole_positions(x: FloatArray, y: FloatArray) -> list[float]:
    """Where a pole inside the data could sit: around the largest |y| and the data quartiles.

    Data that run through a pole of ``1/(x + a)`` blow up there, so the largest
    |y| marks it; the positions are x of that point, its neighbours and the
    midpoints on both sides (a pole lies between two samples more often than on
    one), plus a few quantiles for a pole whose spike the sampling missed.
    """
    a = np.abs(y)
    order = np.argsort(a)[::-1]
    spikes: list[int] = []  # the largest local maxima of |y|, at least 3 samples apart
    for j in (int(v) for v in order):
        peak = (j == 0 or a[j] >= a[j - 1]) and (j == a.size - 1 or a[j] >= a[j + 1])
        if peak and all(abs(j - k) > 2 for k in spikes):
            spikes.append(j)
        if len(spikes) == 3:
            break
    # A pole also flips the sign of y between two samples, with a large jump.
    flips = [j for j in range(a.size - 1) if y[j] * y[j + 1] < 0]
    flips = sorted(flips, key=lambda j: -abs(y[j + 1] - y[j]))[:3]
    near = sorted({float(x[j]) for i in spikes for j in range(max(0, i - 2), min(x.size, i + 3))})
    mids = [0.5 * (near[j] + near[j + 1]) for j in range(len(near) - 1)]
    mids += [0.5 * float(x[j] + x[j + 1]) for j in flips]
    quant = [float(v) for v in np.quantile(x, (0.1, 0.3, 0.5, 0.7, 0.9))]
    return sorted(set(near + mids + quant))


def _candidates(kind: str, x: FloatArray, y: FloatArray) -> list[float]:
    span = float(x[-1] - x[0])
    x0, x1 = float(x[0]), float(x[-1])
    ymax = max(float(np.max(np.abs(y))), 1e-300)
    lengths = np.geomspace(span / 100, 2 * span, 8)
    out: list[float]
    if kind in ("x", "xe"):
        out = [float(v) for v in np.quantile(x, np.linspace(0.05, 0.95, 9))]
        if kind == "xe":
            out += [x0 - 0.25 * span, x0 - 0.1 * span, x1 + 0.25 * span]
    elif kind == "x5":
        out = [float(v) for v in np.quantile(x, (0.1, 0.3, 0.5, 0.7, 0.9))]
    elif kind == "w4":
        out = [float(v) for v in np.geomspace(span / 40, span / 2, 4)]
    elif kind == "kp4":
        out = [float(v) for v in 1.0 / np.geomspace(span / 40, span / 2, 4)]
    elif kind == "u3":
        out = [0.25, 0.5, 0.75]
    elif kind == "xmin":
        out = [x0]
    elif kind == "xmean":
        out = [float(np.mean(x))]
    elif kind == "below":
        out = [x0 - float(v) for v in np.geomspace(span / 200, 3 * span, 8)]
    elif kind in ("sh", "shpole"):
        d = np.geomspace(span / 100, 3 * span, 8)
        out = [float(-x0 + v) for v in d] + [float(-x1 - v) for v in d]
        if kind == "shpole":  # also a pole of 1/(x + a) inside the data
            out += [-v for v in _pole_positions(x, y)]
    elif kind == "w":
        out = [float(v) for v in lengths]
    elif kind == "ws":  # w of either sign: a time constant that may be a growth, not a decay
        out = [float(v) for v in lengths] + [float(-v) for v in lengths]
    elif kind == "wpole":  # w, plus a pole of 1/(x + a) at a data position (a = -position)
        out = [float(v) for v in lengths] + [-v for v in _pole_positions(x, y)]
    elif kind == "kpole":  # k, plus a pole of 1/(1 + k x) at a data position (k = -1/position)
        rate = 1.0 / np.geomspace(span / 50, 3 * span, 7)
        out = [float(v) for v in rate] + [float(-v) for v in rate]
        out += [-1.0 / v for v in _pole_positions(x, y) if v > 0]
    elif kind in ("k", "kp"):
        rate = 1.0 / np.geomspace(span / 50, 3 * span, 7)
        out = [float(v) for v in rate] + ([float(-v) for v in rate] if kind == "k" else [])
    elif kind in ("base", "bl"):
        rate = 1.0 / np.geomspace(span / 50, 3 * span, 7)
        out = [math.exp(-float(v)) for v in rate]
        if kind == "base":
            out += [math.exp(float(v)) for v in rate]
    elif kind in ("e", "ep"):
        out = [0.3, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0]
        if kind == "e":
            out += [-0.5, -1.0, -2.0, -3.0]
    elif kind == "u":
        out = [0.1, 0.3, 0.5, 0.7, 0.9]
    elif kind == "bp":
        out = [float(v) for v in np.geomspace(0.01, 1000, 9)]
    elif kind == "o":
        out = [float(v) for v in np.linspace(-6, 6, 13)]
    elif kind == "lny":
        out = [math.log(ymax) + float(t) for t in np.linspace(-4, 2, 13)]
    elif kind == "ysc":
        out = [ymax * float(v) for v in (0.3, 0.6, 1.0, 1.5, 2.0, 3.0)]
    elif kind == "slope":
        s = max(float(np.ptp(y)), 1e-300) / span
        out = [s * float(v) for v in np.geomspace(0.1, 10, 7)]
    elif kind == "iy":
        out = [float(v) / ymax for v in np.geomspace(0.2, 5, 7)]
    elif kind == "pkx":
        est = peak_estimate(x, y)
        out = [est.xc + d * est.fwhm for d in (0.0, -0.25, 0.25)]
    elif kind == "pkxs":  # a skewed peak: its centre is well off the data maximum
        est = peak_estimate(x, y)
        out = [est.xc + d * est.fwhm for d in (0.0, -0.25, 0.25, -0.7, 0.7)]
    elif kind == "pkw":
        est = peak_estimate(x, y)
        out = [float(v) for v in geomspace_around(est.fwhm, 3.0, 6)]
    elif kind == "lw":
        # SchulzFlory: w = log10(W) with W = uc*(ln10*sigma_x)**2 for a peak of
        # x-sigma sigma_x (x itself is log10 of the abscissa).
        est = peak_estimate(x, y)
        sx = max(est.fwhm / 2.355, 1e-6)
        centre = est.xc + 2.0 * math.log10(math.log(10.0) * sx)
        out = [centre + float(d) for d in np.linspace(-0.9, 0.9, 7)]
    elif kind == "c3":
        out = [-0.3, 0.0, 0.3, 1.0]
    elif kind == "c3w":
        out = [-2.5, -1.0, -0.3, 0.0, 0.3, 1.0, 2.5]
    elif kind == "pu":
        out = [-1.0, 0.25, 0.5, 0.75, 1.5, 2.5]
    elif kind == "sq":
        out = [-5.0, -2.0, -1.0, -0.5, 0.5, 1.0, 2.0, 5.0]
    elif kind == "b23":
        out = [1.5, 2.0, 3.0, 5.0]
    elif kind == "pm":
        out = [0.8, 1.0, 2.0, 5.0, 20.0]
    elif kind == "per":
        p = _dominant_period(x, y)
        out = [p * f for f in (0.85, 0.92, 0.97, 1.0, 1.03, 1.08, 1.2)]
    else:
        raise ValueError(f"unknown guess kind {kind!r}")
    return out


def _thin(lists: list[list[float]]) -> list[list[float]]:
    """Cap the grid at _MAX_GRID points by thinning the longest lists evenly."""
    lists = [list(c) for c in lists]
    while math.prod(len(c) for c in lists) > _MAX_GRID:
        i = max(range(len(lists)), key=lambda j: len(lists[j]))
        if len(lists[i]) <= 3:
            break
        keep = np.unique(np.linspace(0, len(lists[i]) - 1, len(lists[i]) - 1).round().astype(int))
        lists[i] = [lists[i][j] for j in keep]
    return lists


_COND_MAX = 3e3


def _well_conditioned(a: FloatArray) -> bool:
    """False when the linear columns are (nearly) collinear at this grid point.

    Two nonlinear parameters of one kind (Dhyperbl's P2 and P4) tie at a grid
    point, the columns coincide and the linear solve returns huge coefficients
    of opposite sign that cancel (P1 = -P3 = 3e5). Such a point fits no better
    than a one-term model and is not a start the fitter can use.
    """
    if a.shape[1] < 2:
        return True
    norms = np.linalg.norm(a, axis=0)
    if not np.all(np.isfinite(norms)) or np.any(norms <= 0):
        return False
    if a.shape[1] == 2:
        # Unit columns with cosine c have singular values sqrt(1 +- |c|): the condition number
        # without an SVD (two linear coefficients is the common case, e.g. y0 + A f(x)).
        # Near the threshold the Gram form's round-off could flip the verdict: ask the SVD.
        c = abs(float(a[:, 0] @ a[:, 1])) / float(norms[0] * norms[1])
        if c >= 1.0:
            return False
        est = math.sqrt((1.0 + c) / (1.0 - c))
        if not 0.99 * _COND_MAX < est < 1.01 * _COND_MAX:
            return est < _COND_MAX
    return bool(np.linalg.cond(a / norms) < _COND_MAX)


# A pole-free start is kept unless a start with a pole inside the data fits this many times
# better (a data set that really runs through a pole fits orders of magnitude better).
_POLE_FREE_PREFERENCE = 0.2
_POLE_SKIP = 2.0
_STALL = 40  # Nelder-Mead iterations without progress that end a start's polish
_POLE_KINDS = ("wpole", "shpole", "kpole")


def _pole_position(kind: str, v: float) -> float:
    """x of the pole a ``*pole`` parameter value puts in 1/(x + a) or 1/(1 + k x)."""
    return -1.0 / v if kind == "kpole" and v != 0 else -v


def generic_guess(spec: Spec) -> Guess:
    n = len(spec.params)
    li = [i for i, p in enumerate(spec.params) if p in spec.lin]
    held = [i for i in range(n) if spec.kinds.get(spec.params[i]) in _HELD]
    ni = [i for i in range(n) if i not in li and i not in held]
    lb, ub = np.array(spec.lb), np.array(spec.ub)

    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        if spec.positive_x:
            keep = x > 0
            if int(keep.sum()) < max(5, n + 2):
                return None
            x, y = x[keep], y[keep]
        if x.size < n + 2 or float(x[-1] - x[0]) <= 0:
            return None
        def make_grid(kinds: dict[str, str]) -> list[list[float]]:
            lists = [_candidates(kinds[spec.params[i]], x, y) for i in ni]
            return [list(c) for c in itertools.product(*_thin(lists))]

        grids = [make_grid(spec.kinds)]
        if spec.alt_kinds is not None:
            grids.append(make_grid(spec.alt_kinds))

        const = np.zeros(n)
        for i in held:
            const[i] = _candidates(spec.kinds[spec.params[i]], x, y)[0]

        def pvec(theta: FloatArray) -> FloatArray:
            p = const.copy()
            p[ni] = theta
            return p

        veto = [True]  # start_ok applies; the second pass of a start_ok function clears it
        # ``design`` evaluates the model with every linear coefficient zero; ``offset`` is the
        # same value at the same theta, so the last one is kept rather than recomputed.
        last_base: list[tuple[FloatArray, FloatArray]] = []

        def design(theta: FloatArray) -> FloatArray | None:
            if np.any(theta < lb[ni]) or np.any(theta > ub[ni]):
                return None
            p = pvec(theta)
            if veto[0] and spec.start_ok is not None and not spec.start_ok(x, p):
                return None
            if spec.columns is not None:
                base, cols = spec.columns(x, p)
            else:
                base = spec.fn(x, *p)
                cols = []
                for i in li:
                    q = p.copy()
                    q[i] = 1.0
                    cols.append(spec.fn(x, *q) - base)
            last_base[:] = [(theta.copy(), base)]
            if not cols:
                return np.zeros((x.size, 0))
            a = np.column_stack(cols)
            return a if _well_conditioned(a) else None

        if spec.fused is not None and not held and len(li) == 2:
            # Same scores, one closed-form call each (see fit_guess_invspoly); ``_ssr`` uses it.
            setattr(design, "solve", spec.fused(  # noqa: B010
                x, y, pvec, lb[ni], ub[ni], veto, spec.start_ok, _well_conditioned))

        def offset(theta: FloatArray) -> FloatArray:
            if last_base and np.array_equal(last_base[0][0], theta):
                return np.asarray(last_base[0][1], dtype=float)
            return np.asarray(spec.fn(x, *pvec(theta)), dtype=float)

        lb_li, ub_li = [float(v) for v in lb[li]], [float(v) for v in ub[li]]

        def accept(coef: FloatArray) -> bool:
            # NaN fails, as np.all(coef >= lb) did
            return all(a <= v <= b for v, a, b in zip(coef.tolist(), lb_li, ub_li, strict=True))

        poles = [k for k, i in enumerate(ni) if spec.kinds[spec.params[i]] in _POLE_KINDS]
        span = float(x[-1] - x[0])

        def apart(theta: FloatArray) -> bool:
            # Two poles that do not tie: a tied pair mimics one pole but fits far worse.
            pos = [_pole_position(spec.kinds[spec.params[ni[k]]], float(theta[k])) for k in poles]
            return all(abs(u - v) > 0.05 * span for u, v in itertools.combinations(pos, 2))

        # A start function with a veto polishes 12 starts twice over: stop at the noise floor.
        floor = noise_floor_ssr(x, y) if spec.start_ok is not None else None

        def solve() -> tuple[FloatArray, FloatArray] | None:
            with np.errstate(all="ignore"):  # the fused scorer relies on this (see _ssr)
                return solve_grids()

        def solve_grids() -> tuple[FloatArray, FloatArray] | None:
            best: tuple[FloatArray, FloatArray] | None = None
            for grid in grids:
                if best is not None and floor is not None and ssr_of(best) <= floor:
                    break
                sol = varpro(design, y, grid, offset=offset, accept=accept, max_iter=600,
                             refine=spec.polish, starts=12 if spec.start_ok else 4,
                             distinct=apart if len(poles) > 1 else None, good_enough=floor,
                             stall=_STALL if spec.start_ok else 0)
                if sol is not None and (best is None or ssr_of(sol) < ssr_of(best)):
                    best = sol
            return best

        def ssr_of(sol: tuple[FloatArray, FloatArray]) -> float:
            p = pvec(sol[0])
            p[li] = sol[1]
            r = y - np.asarray(spec.fn(x, *p), dtype=float)
            return float(r @ r)

        out = solve()
        if spec.start_ok is not None:
            # Prefer a start the function is well defined at over the whole data (no pole
            # inside); take one that is not only when the data demand it, because data that
            # really run through a pole cannot be fitted by a start without one.
            # A fit within _POLE_SKIP of the noise floor cannot be beaten 5x by one with a pole
            # (that is below the noise): skip the second pass. The floor reads low on some noise
            # draws, so "at the floor" alone left the pass running for 20 s or more.
            if out is None or floor is None or ssr_of(out) > _POLE_SKIP * floor:
                veto[0] = False
                free = solve()
                if free is not None and (
                    out is None or ssr_of(free) < _POLE_FREE_PREFERENCE * ssr_of(out)
                ):
                    out = free
        if out is None:
            return None
        theta, coef = out
        p = pvec(theta)
        p[li] = coef
        return [float(v) for v in p]

    return guess


def build_generic_guesses() -> dict[str, Guess]:
    return {name: spec.custom or generic_guess(spec) for name, spec in SPECS.items()}
