"""What a rank-deficient fit is: a minimum with a flat direction, or not a minimum.

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. A column-normalised Jacobian that is rank deficient
(``fit_covariance.rank_deficient``) has two very different causes:

* the parameters are redundant (``x0`` and the amplitude of a shifted
  exponential). The curve is at its minimum and only the split between them is
  arbitrary: the fit IS converged, those parameters have no standard error.
* the fit collapsed (a decay shorter than the first sample) or ran off along a
  valley (a power law with a = -3e7, b = -5e-7). Not converged.

``at_minimum`` says which. All of these must hold: every parameter has some
influence; no Gauss-Newton step confined to the determined subspace lowers the
cost; the cancellation that makes the columns dependent AT the data points also
holds BETWEEN them (a collapsed peak is dependent only because one sample sees
it); the dependence survives a shake of the parameters (two coinciding peaks
separate); and moving a parameter away, then re-fitting the others, does not
clearly lower the cost (a run-off valley falls away only at finite distance).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import RANK_TOL, residual_jacobian

__all__ = [
    "MIN_GAIN_AT_MINIMUM",
    "PROBE_GAIN",
    "STEP_CUTOFFS",
    "at_minimum",
    "between_jacobian",
    "cancels_between_samples",
    "determined_errors",
    "determined_step",
    "off_sample_points",
    "redundancy_warning",
    "redundant_parameters",
    "undetermined_mask",
]

Resid = Callable[[NDArray[np.float64]], NDArray[np.float64]]

#: Largest relative cost reduction that still counts as "at the minimum", by a
#: determined-subspace step and by the far probe. Measured: redundant fits find
#: at most 1.2e-6 by a step (a collapsed start 0.18) and 2e-3 by the probe
#: (another basin; the run-off valley 0.17).
MIN_GAIN_AT_MINIMUM = 1e-5
PROBE_GAIN = 1e-2
#: Relative singular-value cutoffs a determined-subspace step is tried with.
STEP_CUTOFFS = (RANK_TOL, 1e-6, 1e-3)
_LINE_HALVINGS = 16
_NEAR_TOL = 1e-6  # still (nearly) dependent after the parameters are shaken
_NULL_SHARE = 1e-4  # a parameter with this much of a null vector is undetermined
_CANCEL_TOL = 1e-4  # |sum of the terms| / largest term, between the samples
_OFFSETS = (0.03, 0.1, 0.3, 0.5, 0.7, 0.9, 0.97)
_MAX_INTERVALS = 100
_PROBE_FACTORS = (0.1, 10.0, 1e3, -1.0, -10.0, -1e3)
_PROBE_STEPS = 6


def _svd(
    jac: NDArray[np.float64],
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], int]:
    """``(u, s, vt, column norms, rank)`` of the unit-column Jacobian."""
    norms = np.linalg.norm(jac, axis=0)
    norms[norms == 0] = 1.0
    u, s, vt = np.linalg.svd(jac / norms, full_matrices=False)
    rank = int(np.sum(s > RANK_TOL * s[0])) if s.size and s[0] > 0 else 0
    return u, s, vt, norms, rank


def determined_step(
    jac: NDArray[np.float64], r: NDArray[np.float64], cutoff: float = RANK_TOL
) -> NDArray[np.float64]:
    """Minimum-norm Gauss-Newton step with the directions whose singular value is
    at or below ``cutoff`` (relative) dropped."""
    u, s, vt, norms, rank = _svd(jac)
    if s.size and s[0] > 0:
        rank = min(rank, int(np.sum(s > cutoff * s[0])))
    step = vt[:rank].T @ ((u[:, :rank].T @ r) / s[:rank])
    return np.asarray(-step / norms, dtype=float)


def undetermined_mask(jac: NDArray[np.float64]) -> NDArray[np.bool_]:
    """Columns (parameters) with a material share of a null vector."""
    _, s, vt, norms, rank = _svd(jac)
    share = np.zeros(jac.shape[1])
    if rank < vt.shape[0]:
        share = np.linalg.norm(vt[rank:], axis=0)
    mask = share > _NULL_SHARE
    mask |= np.linalg.norm(jac, axis=0) == 0
    if jac.shape[0] < jac.shape[1]:
        mask[:] = True
    return np.asarray(mask, dtype=bool)


def determined_errors(
    jac: NDArray[np.float64], free_idx: Sequence[int], m: int, s2: float
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``(errors, covar)`` over all ``m`` parameters at a redundancy. The
    covariance is the pseudo-inverse ``(JᵀJ)⁺ · s2``: exact for every parameter
    outside the null space and for the variance of the fitted curve. The errors
    of the parameters in the null space (``undetermined_mask``) are NaN."""
    _, s, vt, norms, rank = _svd(jac)
    vs = vt[:rank].T / s[:rank] / norms[:, None]
    idx = list(free_idx)
    covar = np.zeros((m, m))
    covar[np.ix_(idx, idx)] = vs @ vs.T * s2
    errors = np.full(m, np.nan)
    errors[idx] = np.where(undetermined_mask(jac), np.nan, np.sqrt(np.diag(covar)[idx]))
    return errors, covar


def redundancy_warning(names: Sequence[str]) -> str:
    """The warning for a converged fit whose ``names`` the data cannot separate."""
    if len(names) == 1:
        return f"{names[0]} cannot be determined from these data: hold it"
    listed = ", ".join(names[:-1]) + f" and {names[-1]}"
    return f"{listed} cannot be determined separately from these data: hold one of them"


def off_sample_points(x: NDArray[np.float64], jac: NDArray[np.float64]) -> NDArray[np.float64]:
    """Points between the data's x values: in up to ``_MAX_INTERVALS`` intervals
    spread over the range, and on both sides of each column's largest entry."""
    xs = np.unique(x[np.isfinite(x)])
    if xs.size < 2:
        return np.empty(0)
    n = xs.size - 1
    picked = set(np.linspace(0, n - 1, min(n, _MAX_INTERVALS)).astype(int).tolist())
    for col in range(jac.shape[1]):
        row = int(np.argmax(np.abs(jac[:, col])))
        if row < x.size:
            k = int(np.searchsorted(xs, x[row]))
            picked.update(i for i in (k - 1, k) if 0 <= i < n)
    left = xs[np.array(sorted(picked), dtype=int)]
    width = xs[np.array(sorted(picked), dtype=int) + 1] - left
    return np.asarray((left[:, None] + width[:, None] * np.array(_OFFSETS)).ravel(), dtype=float)


Block = tuple[Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]],
              NDArray[np.float64]]


def between_jacobian(
    blocks: Sequence[Block],
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    jac: NDArray[np.float64],
) -> NDArray[np.float64]:
    """The model's Jacobian (unweighted) at ``off_sample_points``. ``blocks`` are
    ``(model(x, p), x)`` pairs, one per data set, in the order of ``jac``'s rows.
    Empty, which decides nothing against the fit, for a model tied to the data's
    own points."""
    points, row = [], 0
    for model, x in blocks:
        points.append((model, off_sample_points(x, jac[row:row + x.size])))
        row += x.size

    def values(pp: NDArray[np.float64]) -> NDArray[np.float64]:
        out = [np.asarray(model(xo, pp), dtype=float) for model, xo in points]
        if any(v.shape != xo.shape for v, (_, xo) in zip(out, points, strict=True)):
            raise ValueError("model cannot be evaluated between the data points")
        return np.concatenate(out)

    try:
        scale = float(np.linalg.norm(values(p)))
        return residual_jacobian(values, p, free_idx, lower, upper, scale)
    except (ValueError, IndexError, ArithmeticError):
        return np.zeros((0, len(free_idx)))


def cancels_between_samples(jac: NDArray[np.float64], between: NDArray[np.float64]) -> bool:
    """Do the null vectors of ``jac`` also cancel in ``between`` (the Jacobian at
    ``off_sample_points``)?"""
    _, _, vt, norms, rank = _svd(jac)
    if not between.shape[0]:
        return True
    if not np.all(np.isfinite(between)):
        return False
    for v in vt[rank:]:
        terms = between * (v / norms)
        largest = float(np.max(np.linalg.norm(terms, axis=0)))
        if float(np.linalg.norm(terms.sum(axis=1))) > _CANCEL_TOL * largest:
            return False
    return True


def _cost(resid: Resid, p: NDArray[np.float64]) -> float:
    with np.errstate(all="ignore"):
        r = np.asarray(resid(p), dtype=float)
        val = float(r @ r)
    return val if np.isfinite(val) else np.inf


def _descends(
    resid: Resid, p: NDArray[np.float64], free: list[int], jac: NDArray[np.float64],
    r: NDArray[np.float64], lower: NDArray[np.float64], upper: NDArray[np.float64],
) -> bool:
    """Does a determined-subspace step actually lower the cost?

    The step is tried, not predicted: a redundant direction computed by finite
    differences leaves singular values of 1e-10..1e-7 whose predicted gain is
    noise (2 % on a fit nothing improves). Parameters resting on a bound they
    would push through are left out.
    """
    cost = float(r @ r)
    grad = jac.T @ r  # downhill is -grad
    lo, hi = lower[free], upper[free]
    span = hi - lo
    near_lo = np.isfinite(lo) & (p[free] - lo <= 1e-8 * np.where(np.isfinite(span), span, abs(lo)))
    near_hi = np.isfinite(hi) & (hi - p[free] <= 1e-8 * np.where(np.isfinite(span), span, abs(hi)))
    keep = ~((near_lo & (grad > 0)) | (near_hi & (grad < 0)))
    idx = np.asarray(free)[keep]
    if not idx.size:
        return False
    for cutoff in STEP_CUTOFFS:
        step = determined_step(jac[:, keep], r, cutoff)
        for halving in range(_LINE_HALVINGS):
            trial = p.copy()
            trial[idx] = np.clip(p[idx] + step * 0.5**halving, lower[idx], upper[idx])
            if _cost(resid, trial) < cost * (1 - MIN_GAIN_AT_MINIMUM):
                return True
    return False


def _refit_others(
    resid: Resid, p: NDArray[np.float64], others: list[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float,
) -> float:
    """Lowest cost from a few determined-subspace Gauss-Newton steps over ``others``."""
    cost = _cost(resid, p)
    for _ in range(_PROBE_STEPS if others else 0):
        if not np.isfinite(cost):
            break
        jac = residual_jacobian(resid, p, others, lower, upper, y_scale)
        if not np.all(np.isfinite(jac)):
            break
        step = determined_step(jac, np.asarray(resid(p), dtype=float))
        for halving in range(6):
            trial = p.copy()
            trial[others] = np.clip(p[others] + step * 0.5**halving, lower[others], upper[others])
            c_new = _cost(resid, trial)
            if c_new < cost:
                p, cost = trial, c_new
                break
        else:
            break
    return cost


def _inherent(
    resid: Resid, p: NDArray[np.float64], free: list[int], lower: NDArray[np.float64],
    upper: NDArray[np.float64], y_scale: float, deficit: int,
) -> bool:
    """Is the deficiency the model's own (``x0`` with an amplitude, at any
    parameter values) rather than this point's (two peaks on top of each other,
    which a small change of the parameters separates)?"""
    shift = 0.1 * np.random.default_rng(0).uniform(-1.0, 1.0, p.size)
    near = p.copy()
    near[free] = np.clip(np.where(p != 0, p * (1 + shift), shift)[free], lower[free], upper[free])
    jac = residual_jacobian(resid, near, free, lower, upper, y_scale)
    if not np.all(np.isfinite(jac)):
        return False
    _, s, _, _, _ = _svd(jac)
    return int(np.sum(s <= _NEAR_TOL * s[0])) + max(len(free) - s.size, 0) >= deficit


def _valley_falls(
    resid: Resid, p: NDArray[np.float64], free: list[int], moved: NDArray[np.bool_],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float, cost: float,
) -> bool:
    """Is there a clearly lower cost with one parameter somewhere else, the
    others re-fitted? Undetermined parameters (``moved``) are tried far away;
    every parameter is also tried nearby and at order 1 and 10, since a run-off
    valley's exponent barely appears in its null vector."""
    target = cost * (1 - PROBE_GAIN)
    for j, k in enumerate(free):
        value = float(p[k])
        tries = [value + 0.1, value - 0.1, 1.0, -1.0, 10.0, -10.0]
        if moved[j]:
            tries += [value * f for f in _PROBE_FACTORS]
        others = [i for i in free if i != k]
        for trial_value in tries:
            trial = p.copy()
            trial[k] = min(max(trial_value, lower[k]), upper[k])
            if trial[k] == value:
                continue
            try:
                if _refit_others(resid, trial, others, lower, upper, y_scale) < target:
                    return True
            except (ValueError, ArithmeticError, np.linalg.LinAlgError):
                continue
    return False


def at_minimum(
    resid: Resid,
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    y_scale: float,
    jac: NDArray[np.float64],
    between: Callable[[NDArray[np.float64]], NDArray[np.float64]],
) -> bool:
    """Is the rank-deficient point ``p`` nevertheless a minimum of the cost?

    ``jac`` is the residual Jacobian at ``p`` over ``free_idx``; ``between(jac)``
    returns the Jacobian at ``off_sample_points`` (see the module docstring).
    """
    free = list(free_idx)
    try:
        r = np.asarray(resid(p), dtype=float)
        cost = float(r @ r)
        perfect = cost <= (1e-10 * y_scale) ** 2
        if not perfect and _descends(resid, p, free, jac, r, lower, upper):
            return False
        if np.any(np.linalg.norm(jac, axis=0) == 0):  # a dead parameter: collapsed
            return False
        if not cancels_between_samples(jac, between(jac)):
            return False
        deficit = len(free) - _svd(jac)[4]
        if not _inherent(resid, p, free, lower, upper, y_scale, deficit):
            return False
        return perfect or not _valley_falls(
            resid, p, free, undetermined_mask(jac), lower, upper, y_scale, cost
        )
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        return False


def redundant_parameters(
    resid: Resid,
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    y_scale: float,
    jac: NDArray[np.float64],
    between: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    names: Sequence[str],
) -> str:
    """For a rank-deficient ``jac`` at ``p``: the warning naming the redundant
    parameters (``names`` covers all of ``p``) when the fit is at a minimum,
    else ``""`` (not determined, not converged)."""
    if not at_minimum(resid, p, free_idx, lower, upper, y_scale, jac, between):
        return ""
    mask = undetermined_mask(jac)
    return redundancy_warning([str(names[k]) for j, k in enumerate(free_idx) if mask[j]])
