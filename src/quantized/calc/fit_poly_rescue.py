"""Exact solve for a polynomial model the simplex got wrong (offset x).

Pure calc layer. ``curve_fit``'s Nelder-Mead search cannot find a polynomial's
coefficients when x is far from zero (years, timestamps): they are large and
cancel, so it settles far from the data. A polynomial is linear in its
parameters, so this solves it directly in ``u = (x - centre) / half_range``.
The result replaces the simplex's only when that is materially worse, or when
``resolves`` says the simplex's answer may not stand: no standard errors can be
estimated there, or the data are not of ordinary size, or x is far from zero
(``fit_scaling``: a straight line on timestamps is near-optimal, not exact).
That leaves every ordinary, well-conditioned fit exactly as it was.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from quantized.calc._polyfit_stable import centred_basis

__all__ = ["PolySolution", "solve_polynomial_model"]

_Arr = NDArray[np.float64]
_ModelFn = Callable[[_Arr, _Arr], _Arr]
_MAX_POWER = 9
_MATERIAL = 1e-10  # excess residual sum of squares, as a fraction of the total
_REPRODUCES = 1e-6  # allowed |model(x, params) - yFit|, as a fraction of its span
_FLAT = 64 * float(np.finfo(float).eps)  # a span this small beside the values is rounding


@dataclass(frozen=True)
class PolySolution:
    params: _Arr
    y_fit: _Arr
    unit_cov: _Arr  # parameter covariance at unit residual variance; 0 for held ones
    #: set when the powers-of-x ``params`` cannot rebuild ``y_fit``
    scaled: tuple[float, float, list[float]] | None


def _adds_up(value: _Arr, p: _Arr, cols: list[_Arr]) -> bool:
    """Whether the model's ``value`` at ``p`` is ``sum p_k * col_k`` to round-off."""
    terms = np.array([v * col for v, col in zip(p, cols, strict=True)])
    slack = 1e-9 * np.sum(np.abs(terms), axis=0)
    return bool(np.all(np.abs(value - terms.sum(axis=0)) <= slack))


def _powers(model_fcn: _ModelFn, x: _Arr, m: int) -> list[int] | None:
    """The power of x each parameter multiplies, or None for any other model."""

    def at(p: _Arr) -> _Arr:
        return np.asarray(np.asarray(model_fcn(x, p), dtype=float) * np.ones_like(x), dtype=float)

    try:
        with np.errstate(all="ignore"):
            if np.any(at(np.zeros(m)) != 0.0):
                return None
            cols = [at(np.eye(m)[k]) for k in range(m)]
            powers: list[int] = []
            for k, col in enumerate(cols):
                match = next(
                    (j for j in range(_MAX_POWER + 1) if np.allclose(col, x**j, 1e-10, 0.0)), None
                )
                if match is None or match in powers:
                    return None
                # both signs: abs(a) * x passes every positive probe
                if not np.allclose(at(-np.eye(m)[k]), -(x**match), 1e-10, 0.0):
                    return None
                powers.append(match)
            probe = np.linspace(0.7, -1.3, m)
            mixed = 2.9 * (-1.0) ** np.arange(m)
            return powers if all(_adds_up(at(p), p, cols) for p in (probe, -probe, mixed)) else None
    except Exception:  # a strict model may raise anything outside its domain
        return None


def _span(y_fit: _Arr) -> float:
    """What a rebuild error is measured against: the curve's span, or the size of
    its values where the curve is constant and its span only rounding noise."""
    span, size = float(np.ptp(y_fit)), float(np.max(np.abs(y_fit)))
    return (span if span > _FLAT * size else size) or 1.0


def solve_polynomial_model(
    model_fcn: _ModelFn,
    x: _Arr,
    y: _Arr,
    w: _Arr,
    params: _Arr,
    fixed: NDArray[np.bool_],
    lb: _Arr,
    ub: _Arr,
    resolves: Callable[[], bool],
) -> PolySolution | None:
    """The exact weighted fit, if ``model_fcn`` is a polynomial and ``params``
    (the simplex's answer) is materially worse than it, or ``resolves()`` (may a
    near-optimal ``params`` stand?) is False. ``None`` otherwise, including
    when the exact fit would break a bound. Everything is in the caller's units."""
    used = w > 0
    # A search left at an infinite or NaN start was given no start: that is not converged.
    if not all(np.all(np.isfinite(v)) for v in (x, y[used], params)):
        return None
    powers = _powers(model_fcn, x, params.size)
    free = np.flatnonzero(~fixed)
    if powers is None or free.size == 0:
        return None
    held = np.zeros_like(x)
    for k in np.flatnonzero(fixed):
        held = held + params[k] * x ** powers[k]
    free_powers = [powers[k] for k in free]
    degree = max(free_powers)
    centre, half = 0.0, 1.0
    shifted = sorted(free_powers) == list(range(degree + 1))
    offset = held  # what the solve takes off y
    if shifted:
        # Every held power is above the free ones: in u its lower terms are
        # absorbed by the free polynomial, so only the upper ones come off y.
        # Taking the whole term off would cancel the curve away on timestamps.
        top = max(powers)
        _, centre, half, basis = centred_basis(x[used], top)
        t = (x - centre) / half
        upper = np.zeros(top + 1)
        for k in np.flatnonzero(fixed):
            p = powers[k]
            for i in range(degree + 1, p + 1):
                upper[i] += params[k] * math.comb(p, i) * centre ** (p - i) * half**i
        offset = np.asarray(np.polynomial.polynomial.polyval(t, upper), dtype=float)
        design = np.vander(t, degree + 1, increasing=True)
        full = design[used]
        to_x = basis[np.ix_(free_powers, range(degree + 1))]
    else:  # a lower term is missing or held: no shift possible, only column scaling
        design = np.column_stack([x**j for j in free_powers])
        full = design[used]
        to_x = np.eye(free.size)
    sw = np.sqrt(w[used])
    a = full * sw[:, None]
    norms = np.linalg.norm(a, axis=0)
    if a.shape[0] < a.shape[1] or np.any(norms == 0):
        return None
    q, r = np.linalg.qr(a / norms)
    diag = np.abs(np.diag(r))
    if np.min(diag) <= np.max(diag) * a.shape[0] * np.finfo(float).eps:
        return None
    r_inv = np.linalg.inv(r) / norms[:, None]
    coeffs = r_inv @ (q.T @ ((y - offset)[used] * sw))
    out = params.copy()
    if shifted:
        total_u = upper.copy()
        total_u[: degree + 1] = coeffs
        out[free] = (basis @ total_u)[free_powers]
    else:
        out[free] = to_x @ coeffs
    if np.any(out < lb) or np.any(out > ub):
        return None
    y_fit = np.asarray(offset + design @ coeffs, dtype=float)
    with np.errstate(all="ignore"):
        now = np.asarray(model_fcn(x, params), dtype=float)
        cost = float(np.sum(w[used] * (y - now)[used] ** 2))
        best = float(np.sum(w[used] * (y - y_fit)[used] ** 2))
        total = float(np.sum(w[used] * (y[used] - np.average(y[used], weights=w[used])) ** 2))
        if np.isfinite(cost) and cost - best <= _MATERIAL * total and resolves():
            return None
        try:
            again = np.asarray(model_fcn(x, out), dtype=float) * np.ones_like(x)
        except Exception:  # outside a strict model's domain: the search's answer stands
            return None
        # Linear at the probes need not mean linear at the solution (a clamp such
        # as max(a, -5) * x): report nothing the model itself cannot produce.
        if not _adds_up(again, out, [x**j for j in powers]):
            return None
    unit_cov = np.zeros((params.size, params.size))
    half_cov = to_x @ r_inv
    unit_cov[np.ix_(free, free)] = half_cov @ half_cov.T
    scaled = None
    if not np.all(np.abs(again - y_fit) <= _REPRODUCES * _span(y_fit)):
        if shifted:
            u_coeffs = total_u
        else:
            u_coeffs = np.zeros(max(powers) + 1)
            u_coeffs[powers] = out  # u is x here; held terms belong to it too
        scaled = (centre, half, [float(c) for c in u_coeffs])
    return PolySolution(out, y_fit, np.asarray(unit_cov, dtype=float), scaled)
