"""A second, data-driven start for models whose first automatic start can miss.

Pure calc layer. The MATLAB-port heuristics of ``fit_autoguess`` are kept as they
are (golden parity), but they assume a particular shape: an exponential decay
that falls, a Tanh guessed like a Logistic (twice the amplitude). Polynomials are not
here: ``fit_poly_rescue`` solves them exactly. :func:`rescue_start` is only asked when that start
fitted poorly (``fit_start_fallback``). It uses variable projection
(``fit_guess_tools.varpro``): the nonlinear parameters are scanned and polished,
the linear ones solved exactly. Most hysteresis models have no
MATLAB heuristic at all, so ``auto_guess`` uses this for them directly.
"""

from __future__ import annotations

import itertools
import math
from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_guess_tools import prepare, varpro
from .fit_models import FIT_MODELS, evaluate

__all__ = ["DIRECT_MODELS", "rescue_alternatives", "rescue_start"]

FloatArray = NDArray[np.float64]
_Guess = Callable[[FloatArray, FloatArray], "list[float] | None"]
_TINY = 1e-300


def _span(x: FloatArray) -> float:
    return float(x[-1] - x[0])


def _xmax(x: FloatArray) -> float:
    return max(float(np.max(np.abs(x))), _TINY)


def _lengths(x: FloatArray, num: int = 12) -> list[float]:
    """log(tau) candidates from a small fraction of the x span to several spans."""
    s = _span(x)
    return [float(v) for v in np.log(np.geomspace(s / 100, 5 * s, num))]


def _positions(x: FloatArray, num: int = 15) -> list[float]:
    return [float(v) for v in np.quantile(x, np.linspace(0.02, 0.98, num))]


def _solve(
    x: FloatArray,
    y: FloatArray,
    columns: Callable[[FloatArray], Sequence[FloatArray]],
    grid: Sequence[Sequence[float]],
    accept: Callable[[FloatArray], bool] | None = None,
) -> tuple[FloatArray, FloatArray] | None:
    def design(theta: FloatArray) -> FloatArray | None:
        a = np.column_stack(list(columns(theta)))
        return a if np.all(np.isfinite(a)) else None

    return varpro(design, y, grid, starts=3, accept=accept)


# ── Exponentials ────────────────────────────────────────────────────────
def _exponential(sign: float, rise: bool = False) -> _Guess:
    """A*exp(sign*x/tau) + C, or A*(1 - exp(-x/tau)) + C when ``rise``."""

    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        ref = float(x[-1] if sign > 0 else x[0])

        def cols(t: FloatArray) -> list[FloatArray]:
            e = np.exp(sign * (x - ref) / math.exp(float(t[0])))
            return [e, np.ones_like(x)]

        out = _solve(x, y, cols, [[v] for v in _lengths(x, 30)])
        if out is None:
            return None
        theta, (b, c) = out
        tau = math.exp(float(theta[0]))
        amp = float(b) * math.exp(min(-sign * ref / tau, 700.0))  # back to x = 0
        return [-amp, tau, float(c) + amp] if rise else [amp, tau, float(c)]

    return guess


def _stretched(x: FloatArray, y: FloatArray) -> list[float] | None:
    if x[0] < 0:
        return None

    def cols(t: FloatArray) -> list[FloatArray]:
        beta = min(max(float(t[1]), 1e-3), 2.0)
        return [np.exp(-((x / math.exp(float(t[0]))) ** beta)), np.ones_like(x)]

    grid = list(itertools.product(_lengths(x), (0.3, 0.5, 0.7, 1.0, 1.4, 1.8)))
    out = _solve(x, y, cols, grid)
    if out is None:
        return None
    theta, (a, c) = out
    return [float(a), math.exp(float(theta[0])), min(max(float(theta[1]), 1e-3), 2.0), float(c)]


def _biexponential(x: FloatArray, y: FloatArray) -> list[float] | None:
    x0 = float(x[0])

    def cols(t: FloatArray) -> list[FloatArray]:
        return [np.exp(-(x - x0) / math.exp(float(v))) for v in t] + [np.ones_like(x)]

    out = _solve(x, y, cols, list(itertools.combinations(_lengths(x), 2)))
    if out is None:
        return None
    theta, coef = out
    taus = [math.exp(float(v)) for v in theta]
    amps = [float(coef[i]) * math.exp(min(x0 / taus[i], 700.0)) for i in range(2)]
    return [amps[0], taus[0], amps[1], taus[1], float(coef[2])]


# ── Peaks ───────────────────────────────────────────────────────────────
def _peak(name: str) -> _Guess:
    eta = name == "Pseudo-Voigt"

    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        def cols(t: FloatArray) -> list[FloatArray]:
            extra = [min(max(float(t[2]), 0.0), 1.0)] if eta else []
            return [evaluate(name, x, [1.0, float(t[0]), math.exp(float(t[1])), *extra])]

        s = _span(x)
        widths = [float(v) for v in np.log(np.geomspace(s / 200, s / 2, 10))]
        centres = _positions(x, 21) + [float(x[int(np.argmax(np.abs(y)))])]
        lists: list[Sequence[float]] = [centres, widths]
        if eta:
            lists.append((0.1, 0.5, 0.9))
        out = _solve(x, y, cols, list(itertools.product(*lists)))
        if out is None:
            return None
        theta, (a,) = out
        tail = [min(max(float(theta[2]), 0.0), 1.0)] if eta else []
        return [float(a), float(theta[0]), math.exp(float(theta[1])), *tail]

    return guess


# ── Power laws ──────────────────────────────────────────────────────────
def _power(offset: bool) -> _Guess:
    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        s = _xmax(x)
        u = np.abs(x) / s

        def cols(t: FloatArray) -> list[FloatArray]:
            c = [u ** float(t[0])]
            return c + [np.ones_like(x)] if offset else c

        grid = [[float(n)] for n in np.arange(-4.0, 4.01, 0.25) if n != 0]
        out = _solve(x, y, cols, grid)
        if out is None:
            return None
        theta, coef = out
        n = float(theta[0])
        amp = float(coef[0]) * s ** (-n)
        return [amp, n, float(coef[1])] if offset else [amp, n]

    return guess


# ── Sigmoids ────────────────────────────────────────────────────────────
def _sigmoid(name: str) -> _Guess:
    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        def cols(t: FloatArray) -> list[FloatArray]:
            unit = [1.0, math.exp(float(t[0])), float(t[1]), 0.0]
            return [evaluate(name, x, unit), np.ones_like(x)]

        s = _span(x)
        rates = [float(v) for v in np.log(np.geomspace(1.0 / s, 100.0 / s, 9))]
        out = _solve(x, y, cols, list(itertools.product(rates, _positions(x))))
        if out is None:
            return None
        theta, (a, c) = out
        return [float(a), math.exp(float(theta[0])), float(theta[1]), float(c)]

    return guess


# ── Magnetic ────────────────────────────────────────────────────────────
def _curie_weiss(x: FloatArray, y: FloatArray) -> list[float] | None:
    # y = C/(x - theta)  <=>  x*y = C + theta*y, linear in (C, theta).
    a = np.column_stack([np.ones_like(x), y])
    c, theta = np.linalg.lstsq(a, x * y, rcond=None)[0]

    def cols(t: FloatArray) -> list[FloatArray]:
        return [1.0 / (x - float(t[0]))]

    out = _solve(x, y, cols, [[float(theta)]])
    return [float(c), float(theta)] if out is None else [float(out[1][0]), float(out[0][0])]


def _loop(two_part: bool) -> _Guess:
    """Ms*tanh((x - Hc)/Hw) [+ chi*x]."""

    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        def cols(t: FloatArray) -> list[FloatArray]:
            step = np.tanh((x - float(t[0])) / math.exp(float(t[1])))
            return [step, x] if two_part else [step]

        s = _span(x)
        widths = [float(v) for v in np.log(np.geomspace(s / 400, s / 2, 12))]
        out = _solve(x, y, cols, list(itertools.product(_positions(x, 25), widths)),
                     accept=lambda c: bool(c[0] >= 0))
        if out is None:
            return None
        theta, coef = out
        p = [float(coef[0]), float(theta[0]), math.exp(float(theta[1]))]
        return p + [float(coef[1])] if two_part else p

    return guess


def _approach(x: FloatArray, y: FloatArray) -> list[float] | None:
    h = np.abs(x)
    if not np.all(h > 0):
        return None
    ref = float(np.min(h))
    a = np.column_stack([np.ones_like(x), -ref / h, -((ref / h) ** 2), x / _xmax(x)])
    ms, c1, c2, c3 = (float(v) for v in np.linalg.lstsq(a, y, rcond=None)[0])
    if ms <= 0:
        return None
    return [ms, max(c1 * ref / ms, 0.0), max(c2 * ref**2 / ms, 0.0), c3 / _xmax(x)]


def _langevin(background: bool) -> _Guess:
    def guess(x: FloatArray, y: FloatArray) -> list[float] | None:
        s = _xmax(x)

        def cols(t: FloatArray) -> list[FloatArray]:
            alpha = math.exp(float(t[0]))
            if background:
                return [evaluate("Langevin + Background", x, [1.0, alpha, 0.0]), x]
            return [evaluate("Langevin", x, [1.0, 1.0 / alpha])]

        grid = [[float(v)] for v in np.log(np.geomspace(0.1 / s, 1000.0 / s, 25))]
        out = _solve(x, y, cols, grid, accept=lambda c: bool(c[0] >= 0))
        if out is None:
            return None
        theta, coef = out
        alpha = math.exp(float(theta[0]))
        if background:
            return [float(coef[0]), alpha, float(coef[1])]
        return [float(coef[0]), 1.0 / alpha]

    return guess


def _stoner_wohlfarth(x: FloatArray, y: FloatArray) -> list[float] | None:
    s = _xmax(x)

    def cols(t: FloatArray) -> list[FloatArray]:
        return [np.tanh((x - np.sign(x) * float(t[0])) / math.exp(float(t[1])))]

    widths = [float(v) for v in np.log(np.geomspace(s / 400, s, 12))]
    grid = list(itertools.product([float(v) for v in np.linspace(0, 0.8 * s, 25)], widths))
    out = _solve(x, y, cols, grid, accept=lambda c: bool(c[0] >= 0))
    if out is None:
        return None
    theta, (ms,) = out
    return [float(ms), float(theta[0]), math.exp(float(theta[1]))]


# ── Onsets and ramps ────────────────────────────────────────────────────
def _delayed_rise(x: FloatArray, y: FloatArray) -> list[float] | None:
    """Yb, then Yb + A*(1 - exp(-(x - TD)/Tau)) from TD (ExpAssocDelay1)."""

    def cols(t: FloatArray) -> list[FloatArray]:
        unit = [float(t[0]), 0.0, 1.0, math.exp(float(t[1]))]
        return [np.ones_like(x), evaluate("ExpAssocDelay1", x, unit)]

    onsets = [float(v) for v in np.linspace(x[0], x[0] + 0.8 * _span(x), 33)]
    out = _solve(x, y, cols, list(itertools.product(onsets, _lengths(x, 10))))
    if out is None:
        return None
    theta, (yb, a) = out
    return [float(theta[0]), float(yb), float(a), math.exp(float(theta[1]))]


def _two_delayed_rises(x: FloatArray, y: FloatArray) -> list[float] | None:
    def cols(t: FloatArray) -> list[FloatArray]:
        td1, td2, t1, t2 = float(t[0]), float(t[1]), math.exp(float(t[2])), math.exp(float(t[3]))
        first = [td1, td2, 0.0, 1.0, 0.0, t1, t2]
        second = [td1, td2, 0.0, 0.0, 1.0, t1, t2]
        return [np.ones_like(x), evaluate("ExpAssocDelay2", x, first),
                evaluate("ExpAssocDelay2", x, second)]

    onsets = [float(v) for v in np.linspace(x[0], x[0] + 0.7 * _span(x), 12)]
    taus = _lengths(x, 6)
    grid = [[a, b, c, d] for a, b in itertools.combinations(onsets, 2) for c in taus for d in taus]
    out = _solve(x, y, cols, grid)
    if out is None:
        return None
    theta, (yb, a1, a2) = out
    return [float(theta[0]), float(theta[1]), float(yb), float(a1), float(a2),
            math.exp(float(theta[2])), math.exp(float(theta[3]))]


def _sawtooth(x: FloatArray, y: FloatArray) -> list[float] | None:
    """The period and phase from the resets (the steps against the ramp)."""
    d = np.diff(y)
    if d.size < 3:
        return None
    jumps = np.flatnonzero(np.abs(d - np.median(d)) > 0.4 * float(np.ptp(y)))
    if jumps.size < 2:
        return None
    mids = 0.5 * (x[jumps] + x[jumps + 1])
    period = float((mids[-1] - mids[0]) / (mids.size - 1))
    if period <= 0:
        return None
    # The resets sit between samples, so the estimate is off by up to a step: a fine scan of
    # phase and period around it (the curve jumps, so a simplex cannot polish this).
    step = float(np.median(np.diff(x)))
    best, found = math.inf, None
    for t in period * np.linspace(0.97, 1.03, 61):
        for x0 in float(mids[0]) + step * np.linspace(-1.0, 1.0, 41):
            ramp = np.mod((x - x0) / t, 1.0)
            design = np.column_stack([np.ones_like(x), ramp])
            coef = np.linalg.lstsq(design, y, rcond=None)[0]
            ssr = float(np.sum((design @ coef - y) ** 2))
            if ssr < best:
                best, found = ssr, [float(x0), float(coef[0]), float(coef[1]), float(t)]
    return None if found is None else _sawtooth_polish(x, y, found)


def _sawtooth_polish(x: FloatArray, y: FloatArray, p: list[float]) -> list[float]:
    """The least-squares sawtooth with every point on the ramp ``p`` puts it on: then
    ``y = c + s x - A k`` (``k`` = the ramp's number, ``T = A/s``) is linear, so no fraction
    of the scan's step is left in the period. ``p`` itself where that has no such curve."""
    k = np.floor((x - p[0]) / p[3])
    c, s, a = np.linalg.lstsq(np.column_stack([np.ones_like(x), x, -k]), y, rcond=None)[0]
    t = float(a / s) if s else 0.0
    if not t > 0:
        return p
    lo, hi = float(np.max(x - (k + 1) * t)), float(np.min(x - k * t))  # resets between samples
    if not lo < hi:
        return p
    x0 = 0.5 * (lo + hi)
    return [x0, float(c + s * x0), float(a), t]


_RESCUES: dict[str, _Guess] = {
    "Exponential Decay": _exponential(-1.0),
    "Exponential Growth": _exponential(1.0),
    "Saturation Growth": _exponential(-1.0, rise=True),
    "Stretched Exponential": _stretched,
    "Bi-exponential Decay": _biexponential,
    "Gaussian": _peak("Gaussian"),
    "Lorentzian": _peak("Lorentzian"),
    "Pseudo-Voigt": _peak("Pseudo-Voigt"),
    "Power Law": _power(True),
    "Allometric": _power(False),
    "Logistic": _sigmoid("Logistic"),
    "Tanh": _sigmoid("Tanh"),
    "Curie-Weiss": _curie_weiss,
    "Tanh Hysteresis": _loop(False),
    "Two-Component (F+P)": _loop(True),
    "Approach to Saturation": _approach,
    "Langevin + Background": _langevin(True),
    "Langevin": _langevin(False),
    "Stoner-Wohlfarth": _stoner_wohlfarth,
    "ExpAssocDelay1": _delayed_rise,
    "ExpAssocDelay2": _two_delayed_rises,
    "SawtoothWave": _sawtooth,
}
# Models ``auto_guess`` starts from this module directly: no MATLAB heuristic to keep, and the
# registry or grid start misses without the fit looking poor (a kink or a jump reads as noise).
DIRECT_MODELS = frozenset({
    "Tanh Hysteresis", "Two-Component (F+P)", "Approach to Saturation", "Langevin + Background",
    "ExpAssocDelay1", "SawtoothWave",
})


def rescue_start(model: str, x: object, y: object) -> list[float] | None:
    """A data-driven start for ``model``, clipped into its bounds, or None when
    there is none for it or the data cannot give one."""
    fn = _RESCUES.get(model)
    if fn is None:
        return None
    xs, ys = prepare(np.asarray(x, dtype=float), np.asarray(y, dtype=float))
    spec = FIT_MODELS[model]
    if xs.size < spec["nParams"] or xs[-1] <= xs[0]:
        return None
    try:
        with np.errstate(all="ignore"):
            out = fn(xs, ys)
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        return None
    if out is None or len(out) != spec["nParams"] or not all(math.isfinite(v) for v in out):
        return None
    return [float(min(max(v, lo), hi))
            for v, lo, hi in zip(out, spec["lb"], spec["ub"], strict=True)]


def rescue_alternatives(
    model: str, x: object, y: object, keep_held: Callable[[Sequence[float]], list[float]]
) -> list[tuple[str, Callable[[], list[float]]]]:
    """:func:`rescue_start` as an ``extra_starts`` entry of ``flag_stalled_user_start``."""
    if model not in _RESCUES:
        return []

    def build() -> list[float]:
        start = rescue_start(model, x, y)
        if start is None:
            raise ValueError("no data-derived start for these data")
        return keep_held(start)

    return [("data-derived", build)]
