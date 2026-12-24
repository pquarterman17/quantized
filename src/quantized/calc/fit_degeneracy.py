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
cost; no parameter's own contribution is orders of magnitude above the data (a
cancelling pair on its way to infinity); and the model has at least as many
dependent directions at GENERIC parameter values as at this point. The last is
what separates a redundancy from a collapse, a run-off or two coinciding peaks,
all of which belong to the point and vanish elsewhere. It costs four
Jacobians, and the whole classification is capped (``CAP_FLOOR``): past the cap
the answer is the conservative one, not determined and not converged.
"""

from __future__ import annotations

import re
from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import RANK_TOL, residual_jacobian

__all__ = [
    "CAP_FLOOR",
    "MIN_GAIN_AT_MINIMUM",
    "STEP_CUTOFFS",
    "at_minimum",
    "between_jacobian",
    "cancels_between_samples",
    "determined_errors",
    "determined_step",
    "off_sample_points",
    "redundancy_warning",
    "redundancy_warnings",
    "redundant_parameters",
    "undetermined_mask",
]

Resid = Callable[[NDArray[np.float64]], NDArray[np.float64]]

#: Largest relative cost reduction that still counts as "at the minimum", by a
#: determined-subspace step. Measured: redundant fits find at most 1.2e-6 (a
#: collapsed start 0.18).
MIN_GAIN_AT_MINIMUM = 1e-5
#: The classification may call the residuals as often as the fit itself did, and
#: at least this often.
CAP_FLOOR = 200
#: Relative singular-value cutoffs a determined-subspace step is tried with.
STEP_CUTOFFS = (RANK_TOL, 1e-6, 1e-3)
_LINE_HALVINGS = 8
_NEAR_TOL = 1e-6  # still (nearly) dependent at another point
_NULL_SHARE = 1e-4  # a parameter with this much of a null vector is undetermined
_CANCEL_TOL = 1e-4  # |sum of the terms| / largest term, between the samples
_OFFSETS = (0.03, 0.1, 0.3, 0.5, 0.7, 0.9, 0.97)
_MAX_INTERVALS = 100
#: A parameter whose linearised contribution |p|.|dr/dp| is this many times the
#: whole data is cancelled by another one: a pair running off to infinity.
_RUNAWAY = 1e4
_LISTED = 6  # names (or data sets) a warning lists before "and N more"
_DATA_SET = re.compile(r"^(.*) \(data set (\d+)\)$")


def _svd(
    jac: NDArray[np.float64], tol: float = RANK_TOL
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], int]:
    """``(u, s, vt, column norms, rank)`` of the unit-column Jacobian."""
    norms = np.linalg.norm(jac, axis=0)
    norms[norms == 0] = 1.0
    u, s, vt = np.linalg.svd(jac / norms, full_matrices=False)
    rank = int(np.sum(s > tol * s[0])) if s.size and s[0] > 0 else 0
    return u, s, vt, norms, rank


def determined_step(
    jac: NDArray[np.float64], r: NDArray[np.float64], cutoff: float = RANK_TOL
) -> NDArray[np.float64]:
    """Minimum-norm Gauss-Newton step with the directions whose singular value is
    at or below ``cutoff`` (relative) dropped."""
    u, s, vt, norms, rank = _svd(jac, cutoff)
    step = vt[:rank].T @ ((u[:, :rank].T @ r) / s[:rank])
    return np.asarray(-step / norms, dtype=float)


def undetermined_mask(jac: NDArray[np.float64], tol: float = RANK_TOL) -> NDArray[np.bool_]:
    """Columns (parameters) with a material share of a null vector."""
    _, s, vt, norms, rank = _svd(jac, tol)
    share = np.zeros(jac.shape[1])
    if rank < vt.shape[0]:
        share = np.linalg.norm(vt[rank:], axis=0)
    mask = share > _NULL_SHARE
    mask |= np.linalg.norm(jac, axis=0) == 0
    if jac.shape[0] < jac.shape[1]:
        mask[:] = True
    return np.asarray(mask, dtype=bool)


def determined_errors(
    jac: NDArray[np.float64], free_idx: Sequence[int], m: int, s2: float, tol: float = RANK_TOL
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``(errors, covar)`` over all ``m`` parameters at a redundancy. The
    covariance is the pseudo-inverse ``(JᵀJ)⁺ · s2``: exact for every parameter
    outside the null space and for the variance of the fitted curve. The errors
    of the parameters in the null space (``undetermined_mask``) are NaN."""
    _, s, vt, norms, rank = _svd(jac, tol)
    vs = vt[:rank].T / s[:rank] / norms[:, None]
    idx = list(free_idx)
    covar = np.zeros((m, m))
    covar[np.ix_(idx, idx)] = vs @ vs.T * s2
    errors = np.full(m, np.nan)
    errors[idx] = np.where(undetermined_mask(jac, tol), np.nan, np.sqrt(np.diag(covar)[idx]))
    return errors, covar


def _listed(items: Sequence[str]) -> str:
    if len(items) > _LISTED + 1:
        return ", ".join(items[:_LISTED]) + f" and {len(items) - _LISTED} more"
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + f" and {items[-1]}"


def redundancy_warning(names: Sequence[str], hold: int = 1, data_sets: Sequence[str] = ()) -> str:
    """The warning for a converged fit whose ``names`` the data cannot separate:
    ``hold`` is how many of them must be held. ``data_sets`` (two or more) says
    the same group occurs separately in each of those data sets."""
    where = f" in data sets {_listed(data_sets)}" if data_sets else ""
    each = " in each" if data_sets else ""
    if len(names) == 1:
        return f"{names[0]} cannot be determined from these data{where}: hold it{each}"
    many = "one" if hold <= 1 else str(hold)
    return (f"{_listed(names)} cannot be determined separately from these data{where}: "
            f"hold {many} of them{each}")


def redundancy_warnings(
    jac: NDArray[np.float64], names: Sequence[str], tol: float = RANK_TOL
) -> list[str]:
    """One warning per independent group of dependent columns (``names`` covers
    the columns). A group repeated in several data sets of a global fit is one
    warning naming them."""
    _, _, vt, _, rank = _svd(jac, tol)
    proj = vt[rank:].T @ vt[rank:]  # projector on the null space: block diagonal by group
    left = np.flatnonzero(undetermined_mask(jac, tol)).tolist()
    groups: list[tuple[list[str], int, list[str]]] = []
    while left:
        group = [left.pop(0)]
        for j in group:  # grows while it is walked
            joined = [i for i in left if abs(proj[i, j]) > _NULL_SHARE]
            group += joined
            left = [i for i in left if i not in joined]
        hold = max(int(round(float(sum(proj[j, j] for j in group)))), 1)
        members = [str(names[j]) for j in sorted(group)]
        found = [_DATA_SET.match(n) for n in members]
        sets = {f.group(2) for f in found if f}
        if len(sets) == 1 and all(found):
            bare = [f.group(1) for f in found if f]
            for other in groups:
                if other[0] == bare and other[1] == hold and other[2]:
                    other[2].extend(sets)
                    break
            else:
                groups.append((bare, hold, list(sets)))
        else:
            groups.append((members, hold, []))
    out = []
    for members, hold, sets_of in groups:
        if len(sets_of) == 1:
            members = [f"{n} (data set {sets_of[0]})" for n in members]
        out.append(redundancy_warning(members, hold, sets_of if len(sets_of) > 1 else ()))
    return out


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


def _generic_points(
    p: NDArray[np.float64], p0: NDArray[np.float64], free: list[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64],
) -> list[NDArray[np.float64]]:
    """Points the solution has less and less say in: the solution shaken by
    10 %, the start by 30 %, the start's magnitudes, and one that knows neither."""
    u = np.random.default_rng(0).uniform(-1.0, 1.0, (5, p.size))
    near = np.where(p != 0, p * (1 + 0.1 * u[0]), 0.1 * u[0])
    other = np.where(p0 != 0, p0 * (1 + 0.3 * u[1]), 0.65 + 0.35 * u[1])
    third = np.where(p0 != 0, p0 * 10 ** (0.3 * u[2]), 0.9 + 0.6 * u[3])
    out = []
    for values in (near, other, third, 1.65 + 1.35 * u[4]):
        q = p.copy()
        q[free] = np.clip(values, lower, upper)[free]
        out.append(q)
    return out


def _structural(
    generic: Resid, points: Sequence[NDArray[np.float64]], free: list[int],
    lower: NDArray[np.float64], upper: NDArray[np.float64], y_scale: float, deficit: int,
) -> bool:
    """Is the model itself deficient by at least ``deficit``, at every one of the
    generic ``points`` that says anything (finite, no dead column)?"""
    told = False
    for q in points:
        try:
            jac = residual_jacobian(generic, q, free, lower, upper, y_scale)
        except _Capped:
            raise
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            continue  # a model undefined there says nothing
        if not np.all(np.isfinite(jac)) or np.any(np.linalg.norm(jac, axis=0) == 0):
            continue
        _, s, _, _, _ = _svd(jac)
        if int(np.sum(s <= _NEAR_TOL * s[0])) + max(len(free) - s.size, 0) < deficit:
            return False
        told = True
    return told


class _Capped(ValueError):
    """The classification reached its evaluation budget."""


def _capped(resid: Resid, left: list[int]) -> Resid:
    def call(p: NDArray[np.float64]) -> NDArray[np.float64]:
        left[0] -= 1
        if left[0] < 0:
            raise _Capped("classification budget spent")
        return resid(p)

    return call


def at_minimum(
    resid: Resid,
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    y_scale: float,
    jac: NDArray[np.float64],
    p0: NDArray[np.float64],
    *,
    generic: Resid | None = None,
    budget: int = CAP_FLOOR,
    tol: float = RANK_TOL,
) -> bool:
    """Is the rank-deficient point ``p`` nevertheless a minimum of the cost, with
    a deficiency that is the model's own?

    ``jac`` is the residual Jacobian at ``p`` over ``free_idx`` and ``p0`` the
    start values. ``generic`` is what the generic points are judged on (``resid``
    unless x has to be re-based, ``fit_conditioning.shifted_residual``).
    ``budget`` caps the residual calls (see the module docstring).
    """
    free = list(free_idx)
    left = [max(int(budget), CAP_FLOOR)]
    probe = _capped(resid, left)
    try:
        r = np.asarray(probe(p), dtype=float)
        perfect = float(r @ r) <= (1e-10 * y_scale) ** 2
        norms = np.linalg.norm(jac, axis=0)
        if np.any(norms == 0):  # a dead parameter: collapsed
            return False
        if np.any(np.abs(p[free]) * norms > _RUNAWAY * max(y_scale, float(np.linalg.norm(r)))):
            return False
        if not perfect and _descends(probe, p, free, jac, r, lower, upper):
            return False
        deficit = len(free) - _svd(jac, tol)[4]
        return _structural(
            probe if generic is None else _capped(generic, left),
            _generic_points(p, p0, free, lower, upper), free, lower, upper, y_scale, deficit,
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
    p0: NDArray[np.float64],
    names: Sequence[str],
    *,
    generic: Resid | None = None,
    budget: int = CAP_FLOOR,
    tol: float = RANK_TOL,
) -> list[str]:
    """For a rank-deficient ``jac`` at ``p``: the warnings naming the redundant
    parameters (``names`` covers all of ``p``) when the fit is at a minimum,
    else ``[]`` (not determined, not converged)."""
    if not at_minimum(resid, p, free_idx, lower, upper, y_scale, jac, p0,
                      generic=generic, budget=budget, tol=tol):
        return []
    return redundancy_warnings(jac, [str(names[k]) for k in free_idx], tol)
