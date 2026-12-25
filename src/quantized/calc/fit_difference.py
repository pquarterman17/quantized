"""Difference steps for fit errors and bands, sized by what they do to the curve.

Pure calc layer (docs/fit_scaling_design.md). A step proportional to ``|p|`` is too
wide for a narrow line at a large position, and one grown until it shows against the
norm of the data passes a small signal on a large baseline. Both show in the
same way: a single step moves the curve by a visible part of its spread, and not in a
straight line. Such a step is cut (:func:`balanced_effect`); every other one is the step
used before.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import jtj_covariance
from .fit_scaling import centred_norm

__all__ = ["Jacobian", "band_jacobian", "residual_jacobian"]

Arr = NDArray[np.float64]
Curve = Callable[[Arr], Arr]

_EPS = float(np.finfo(float).eps)
_TINY = float(np.finfo(float).tiny)
_STEP = _EPS ** (1 / 3)
_WIDEST = 1e-2  # most a step may move the curve, as a fraction of its spread
_WIDEST_BAND = 1e-3  # ... for a band's one-sided step, whose error is of first order
_CUTS = 8
_LINEAR = 1e-9  # curvature of a model that is linear in a parameter, to round-off
_LINEAR_BAND = 1e-7  # ... over a band's shorter step, where terms that cancel leave more
_ONE_WAY = 0.1  # effect one way over the other, of a step that left where the parameter is
_FAR_LINEAR = 1e4  # spreads a linear parameter is moved by, to bring out every digit
_DISTINCT = 1e-5  # least independent part of a non-linear column on x far from zero
_HESSIAN_DISTINCT = 1e-8  # least eigenvalue of the normalised JᵀJ for a Hessian with cut steps
_HESSIAN_STEP = 0.05  # standard deviations of a parameter, the others held


def balanced_effect(size: float, spread: float) -> float:
    """The change of a curve of norm ``size`` and ``spread`` (its norm about the mean)
    for which a central difference has as much round-off as curvature error."""
    return float(spread * (_EPS * max(size / spread, 1.0)) ** (1 / 3))


def _straight(above: Arr, below: Arr, tolerance: float = _LINEAR) -> bool:
    """Whether the changes of a curve for steps of a parameter up and down are those of a
    model linear in it, to round-off."""
    first = float(np.linalg.norm(above - below))
    return 0 < first < math.inf and bool(np.linalg.norm(above + below) <= tolerance * first)


@dataclass(frozen=True)
class Jacobian:
    """``jac`` with, per column, whether its step had to be ``cut`` and whether it is
    exactly ``linear`` (looked for only where x is far from zero, ``offset``)."""

    jac: Arr
    cut: NDArray[np.bool_]
    linear: NDArray[np.bool_]
    offset: bool
    error: float = 0.0  # relative, of a column with a balanced step

    def covariance(self, s2: float) -> Arr | None:
        """``(JᵀJ)⁻¹ s2``. On x far from zero a slope and an intercept have nearly the same
        column: there the columns are brought to unit length first, and what the linear ones
        leave of the others must exceed the error of a difference, else ``None``."""
        if not self.offset and not self.cut.any():
            return jtj_covariance(self.jac, s2)
        norms = np.linalg.norm(self.jac, axis=0)
        if not norms.size or not np.all(np.isfinite(norms)) or not np.all(norms > 0):
            return None
        unit = self.jac / norms
        if not self.offset:
            if np.linalg.svd(unit, compute_uv=False)[-1] < 3 * self.error:
                return None  # parameters that differ by no more than the error of their columns
            return jtj_covariance(self.jac, s2)
        rest = unit[:, ~self.linear]
        if self.linear.any():
            q, _ = np.linalg.qr(unit[:, self.linear])
            rest = rest - q @ (q.T @ rest)
        if rest.size and float(np.linalg.svd(rest, compute_uv=False)[-1]) < _DISTINCT:
            return None
        cov = jtj_covariance(unit, s2)
        return None if cov is None else np.asarray(cov / np.outer(norms, norms), dtype=float)

    def hessian_steps(self, s2: float) -> Arr | None:
        """Widest second-difference step of each parameter: ``inf`` where the usual one
        holds. ``None`` when, beside a cut step, the parameters are too nearly dependent
        for second differences."""
        most = np.full(self.cut.size, math.inf)
        if not self.offset and not self.cut.any():
            return most
        norms = np.linalg.norm(self.jac, axis=0)
        if not np.all(np.isfinite(norms)) or not np.all(norms > 0):
            return None
        if np.linalg.svd(self.jac / norms, compute_uv=False)[-1] ** 2 < _HESSIAN_DISTINCT:
            return None
        most[self.cut] = _HESSIAN_STEP * math.sqrt(s2) / norms[self.cut]
        return np.asarray(np.maximum(most, _TINY), dtype=float)


def _resolved_step(
    resid: Curve, p: Arr, k: int, r0: Arr, ref: float, spread: float, sign: float,
    lo: float, hi: float, scaled: bool,
) -> tuple[float, bool]:
    """Difference step for ``p[k]``: ``eps^(1/3)·|p|``, grown x10 until the
    residual change it causes is itself resolved (``>= eps^(1/3)·ref``).

    A step proportional to ``|p|`` collapses for a parameter that merely
    happens to sit near zero (a slope of 4e-6 on unit-scale data): the
    residual then changes by less than its own round-off and the standard
    error came out 1.7e-3 wrong (review item 14). Growing the step until the
    EFFECT is measurable needs no guess about the parameter's "natural"
    scale: a genuinely small-scale parameter (tau = 1e-6 s) already has a
    resolved effect at the first step and is not touched.

    A step that moves the curve by more than ``_WIDEST`` of its ``spread``, in a parameter
    the model is not linear in, is cut until it has the balanced effect; the flag
    returned says so. In a ``scaled`` solve a step grown past the parameter itself that has
    an effect one way only is taken back: a decay that is over before the first point has
    no effect on the data, however slow a decay the step would turn it into (in the
    caller's units the rank test sees that).
    """
    h = first = float(_STEP * abs(float(p[k])) if p[k] != 0 else _STEP * 1e-8)
    fine = balanced_effect(ref, spread)
    target = _STEP * ref if _STEP * ref <= _WIDEST * spread else fine

    def change(step: float) -> Arr:
        trial = p.copy()
        trial[k] += sign * step
        return np.asarray(np.asarray(resid(trial), dtype=float) - r0, dtype=float)

    def inside(step: float) -> bool:  # a strict model is never evaluated outside its box
        return bool(lo <= p[k] + sign * step <= hi)

    for _ in range(24):
        diff = change(h)
        if not np.all(np.isfinite(diff)) or float(np.linalg.norm(diff)) >= target:
            break
        h *= 10.0
    if scaled and h > max(abs(float(p[k])), first) and p[k] != 0 and inside(-h):
        ways = sorted(float(np.linalg.norm(d)) for d in (diff, change(-h)))
        if ways[0] < _ONE_WAY * ways[1]:
            return first, False
    cut = False
    for _ in range(_CUTS):
        effect = float(np.linalg.norm(diff))
        if not _WIDEST * spread < effect < math.inf:
            break
        if inside(-h) and _straight(diff, change(-h)):
            break
        h, cut = h * fine / effect, True
        diff = change(h)
    return h, cut


def _linear_column(
    curve: Curve, p: Arr, k: int, mid: Arr, spread: float,
    lo: float = -math.inf, hi: float = math.inf,
) -> Arr | None:
    """The derivative by ``p[k]`` over a quarter of its value either way, or as much more
    as moves the curve by ``_FAR_LINEAR`` of its ``spread``, where the curve is linear in
    ``p[k]`` over that range (a slope, an intercept, an amplitude): exact to round-off.
    Else ``None``."""
    h, ok = abs(float(p[k])) / 4 or 1e-8, np.isfinite(mid)
    for _ in range(4):
        up, dn = p.copy(), p.copy()
        up[k], dn[k] = p[k] + h, p[k] - h
        if dn[k] < lo or up[k] > hi:
            break
        try:
            with np.errstate(all="ignore"):
                above, below = (np.asarray(curve(q), dtype=float) for q in (up, dn))
        except (ValueError, ArithmeticError):
            break  # outside a strict model's domain
        effect = float(np.linalg.norm((above - below)[ok]))
        if 0 < effect < _FAR_LINEAR * spread:
            h *= 2 * _FAR_LINEAR * spread / effect
        elif _straight((above - mid)[ok], (below - mid)[ok]):
            return np.asarray((above - below) / float(up[k] - dn[k]), dtype=float)
        else:
            break
    return None


def residual_jacobian(
    resid: Curve,
    p: Arr,
    idx: Sequence[int],
    lower: Arr | None = None,
    upper: Arr | None = None,
    scale: float = 0.0,
    spread: float = 0.0,
    offset: bool = False,
    scaled: bool = False,
) -> Jacobian:
    """Finite-difference Jacobian of ``resid(p)`` w.r.t. ``p[idx]``.

    Central differences with the step of ``_resolved_step``: ``eps^(1/3)·|p|``
    at least, grown until the residual change is resolved against
    ``max(|resid|, scale)`` (``scale`` = the norm of the weighted data, so a
    perfect fit, whose residual is ~0, still has a reference), and cut where it is
    too wide against ``spread`` (the same norm about the mean). A parameter
    within one step of its ``lower``/``upper`` bound uses a one-sided
    difference that stays inside the box, so a model only defined there
    (``sqrt(w)`` with ``w >= 0``) is never evaluated outside it. ``offset``: x is
    far from zero, so linear parameters get a step wide enough for every digit.
    ``scaled``: ``p`` is in the units of ``fit_scaling``, not the caller's.
    """
    p = np.asarray(p, dtype=float)
    r0 = np.asarray(resid(p), dtype=float)
    n = len(idx)
    jac, cut, linear = np.zeros((r0.size, n)), np.zeros(n, dtype=bool), np.zeros(n, dtype=bool)
    size = float(np.linalg.norm(r0))
    ref = max(size, float(scale), _TINY)
    spread = max(size, spread) or ref
    for j, k in enumerate(idx):
        lo = -math.inf if lower is None else float(lower[k])
        hi = math.inf if upper is None else float(upper[k])
        column = _linear_column(resid, p, k, r0, spread, lo, hi) if offset else None
        if column is not None:
            jac[:, j], linear[j] = column, True
            continue
        sign = -1.0 if p[k] + _STEP * max(abs(float(p[k])), 1e-300) > hi else 1.0
        h, cut[j] = _resolved_step(resid, p, k, r0, ref, spread, sign, lo, hi, scaled)
        up, dn = p.copy(), p.copy()
        up[k] += h
        dn[k] -= h
        # A cut step may be a few float spacings of p[k]: divide by the distance really made.
        above, below = (up[k] - p[k], p[k] - dn[k]) if cut[j] else (h, h)
        if up[k] > hi and dn[k] >= lo:  # backward difference
            jac[:, j] = (r0 - np.asarray(resid(dn), dtype=float)) / below
        elif dn[k] < lo and up[k] <= hi:  # forward difference
            jac[:, j] = (np.asarray(resid(up), dtype=float) - r0) / above
        else:
            jac[:, j] = (
                np.asarray(resid(up), dtype=float) - np.asarray(resid(dn), dtype=float)
            ) / (above + below)
    return Jacobian(jac, cut, linear, offset, (balanced_effect(ref, spread) / spread) ** 2)


def band_jacobian(model: Curve, p: Arr, y: Arr, offset: bool) -> Arr:
    """Derivatives of the curve ``y = model(p)`` by every parameter: forward differences
    over ``max(1e-7 |p|, 1e-10)``. A step that moves the curve by more than
    ``_WIDEST_BAND`` of its spread (a position far from zero, a time constant of 1e-9) is
    cut to a central difference with the balanced effect. ``offset`` as above."""
    jac = np.zeros((y.size, p.size))
    ok = np.isfinite(y)
    size = float(np.linalg.norm(y[ok]))
    spread = centred_norm(y[ok], np.ones(int(ok.sum())))
    if offset:
        spread = spread or size  # one point has none
    for j in range(p.size):
        column = _linear_column(model, p, j, y, spread) if offset else None
        if column is not None:
            jac[:, j] = column
            continue
        h = max(abs(float(p[j])) * 1e-7, 1e-10)

        def change(step: float, j: int = j) -> tuple[Arr, float]:
            q = p.copy()
            q[j] += step
            return np.asarray(np.asarray(model(q), dtype=float) - y, dtype=float), q[j]

        above, _ = change(h)
        jac[:, j] = above / h
        try:
            for _ in range(_CUTS):
                effect = float(np.linalg.norm(above[ok]))
                if not 0 < _WIDEST_BAND * spread < effect < math.inf:
                    break
                if _straight(above[ok], change(-h)[0][ok], _LINEAR_BAND):
                    break
                h *= balanced_effect(size, spread) / effect
                (above, up), (below, dn) = change(h), change(-h)
                jac[:, j] = (above - below) / (up - dn)
        except (ValueError, ArithmeticError):
            pass  # a strict model at the edge of its domain: the last step that worked
    return jac
