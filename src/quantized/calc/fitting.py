"""Bounded nonlinear curve-fitting engine. Port of fitting.curveFit.

Pure calc layer. Mirrors MATLAB's toolbox-free approach: an unconstrained
Nelder-Mead optimizer (scipy ``minimize``, like ``fminsearch``) over a logit/log
*bound transform*, with parameter errors from a central-difference numerical
Hessian (or, by default, the Gauss-Newton ``(JᵀWJ)⁻¹`` -- ``calc.fit_covariance``).
Constraints/ParamNames are not yet supported (Lower/Upper/Weights/Fixed are).
Returns a result dict with the MATLAB struct fields plus the extras documented
on ``curve_fit``.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from .fit_conditioning import OFFSET_NOTE, large_offset, refine_offset, shifted_residual
from .fit_covariance import (
    COVARIANCE_METHODS,
    RANK_TOL,
    UNDETERMINED_WARNING,
    hessian_covariance,
    jtj_covariance,
    rank_deficient,
    residual_jacobian,
)
from .fit_degeneracy import (
    between_jacobian,
    cancels_between_samples,
    determined_errors,
    redundant_parameters,
)
from .fit_metrics import fit_metrics, negligible_ss
from .fit_polish import finish
from .fit_simplex import (
    function_tolerance,
    initial_simplex,
    nudge_inside,
    simplex_search,
    solver_scales,
    stalled_parameters,
    tolerance_factor,
)

__all__ = ["curve_fit", "observation_variance"]

_EPS = float(np.finfo(float).eps)
_HESSIAN_SIDE_MAX = 20
ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]


def _bound_to_free(pb: float, lo: float, hi: float) -> float:
    if lo == -math.inf and hi == math.inf:
        return pb
    if lo > -math.inf and hi == math.inf:
        return math.log(pb - lo + _EPS)
    if lo == -math.inf and hi < math.inf:
        return -math.log(hi - pb + _EPS)
    t = (pb - lo) / (hi - lo)
    t = max(min(t, 1 - _EPS), _EPS)
    return math.log(t / (1 - t))


def _free_to_bound(pf: float, lo: float, hi: float) -> float:
    if lo == -math.inf and hi == math.inf:
        return pf
    if lo > -math.inf and hi == math.inf:
        return lo + math.exp(pf)
    if lo == -math.inf and hi < math.inf:
        return hi - math.exp(-pf)
    return lo + (hi - lo) / (1 + math.exp(min(-pf, 700.0)))  # exp(710) overflows


def _bound_jacobian(pf: float, lo: float, hi: float) -> float:
    if lo == -math.inf and hi == math.inf:
        return 1.0
    if lo > -math.inf and hi == math.inf:
        return math.exp(pf)
    if lo == -math.inf and hi < math.inf:
        return math.exp(-pf)
    s = 1 / (1 + math.exp(min(-pf, 700.0)))
    return (hi - lo) * s * (1 - s)


def _numerical_hessian(
    fun: Callable[[NDArray[np.float64]], float], x0: NDArray[np.float64]
) -> NDArray[np.float64]:
    n = x0.size
    hmat = np.zeros((n, n))
    f0 = fun(x0)
    h = np.maximum(np.abs(x0) * 1e-4, 1e-6)
    def perturb(signs: dict[int, int]) -> NDArray[np.float64]:
        v = x0.copy()
        for idx, sgn in signs.items():
            v[idx] += sgn * h[idx]
        return v

    for i in range(n):
        hmat[i, i] = (fun(perturb({i: 1})) - 2 * f0 + fun(perturb({i: -1}))) / h[i] ** 2
    for i in range(n):
        for j in range(i + 1, n):
            hmat[i, j] = (
                fun(perturb({i: 1, j: 1}))
                - fun(perturb({i: 1, j: -1}))
                - fun(perturb({i: -1, j: 1}))
                + fun(perturb({i: -1, j: -1}))
            ) / (4 * h[i] * h[j])
            hmat[j, i] = hmat[i, j]
    return hmat


def weights_from_dy(dy: ArrayLike, n: int) -> NDArray[np.float64]:
    """Per-point 1-sigma errors ``dy`` -> least-squares weights ``1/dy**2``.

    The single canonical error->weight convention shared by every fit entry
    point (``/fit``, ``/equation/fit``, ``/scan``) so "use the plotted error
    column" means the same thing everywhere. Validates length and that every
    entry is finite and strictly positive (a zero error would demand infinite
    weight).
    """
    dyv = np.asarray(dy, dtype=float).ravel()
    if dyv.size != n:
        raise ValueError("dy must have the same length as x")
    if not bool(np.all(np.isfinite(dyv))) or bool(np.any(dyv <= 0)):
        raise ValueError("dy entries must be finite and > 0")
    return np.asarray(1.0 / dyv**2, dtype=float)


def curve_fit(
    x: ArrayLike,
    y: ArrayLike,
    model_fcn: ModelFn,
    p0: Sequence[float],
    *,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    weights: ArrayLike | None = None,
    fixed: Sequence[bool] | None = None,
    max_iter: int | None = None,
    max_iter_per_param: int | None = None,
    tol_fun: float = 1e-12,
    tol_x: float = 1e-10,
    calc_errors: bool = True,
    covariance: str = "jtj",
    scale_errors: bool = True,
    legacy_metrics: bool = False,
    param_names: Sequence[str] | None = None,
    classify_redundancy: bool = True,
) -> dict[str, Any]:
    """Bounded nonlinear least-squares fit. Port of fitting.curveFit.

    ``model_fcn(x, p) -> y``. Returns params/errors/covar/residuals/yFit plus
    R2/chiSqRed/RMSE/AIC and fit metadata.

    ``weights`` are least-squares weights used as given (Origin "direct
    weighting"); ``weights_from_dy`` turns 1-sigma error bars into the
    instrumental ``1/dy²``. ``covariance`` picks the parameter-error method
    (``calc.fit_covariance``): ``"jtj"`` (default; Origin / scipy
    ``curve_fit``) or ``"hessian"`` (MATLAB curveFit; the golden tests pin it).
    Both are returned as ``errorsJtj``/``errorsHessian`` (the unselected
    Hessian only up to 20 free parameters; NaN beyond, as it costs O(k²)). ``scale_errors``
    (Origin's "Scale Error with sqrt(Reduced Chi-Sqr)", default on) only
    matters for a weighted fit: off = the weights are absolute 1/sigma²
    (scipy ``absolute_sigma=True``). Metrics follow ``calc.fit_metrics``.
    A free parameter that never left its start while the cost still falls
    along it is reported in ``warnings`` and forces ``exitFlag`` 0, as do a
    model that is undefined (NaN/inf) at the fitted parameters and a fit that
    ends worse than a constant (R² < 0).

    A rank-deficient final Jacobian (``fit_covariance.rank_deficient``) is one of
    two things (``fit_degeneracy.at_minimum``): not a minimum (``exitFlag`` 0,
    warned), or a redundancy at the minimum, which stays converged with a warning
    naming the parameters (``param_names``) the data cannot separate; their
    standard errors are NaN. ``classify_redundancy=False`` skips that question
    (for inner loops that read only ``params``): ``exitFlag``/``warnings`` then
    say nothing reliable about a rank-deficient fit.

    Fewer observations than free parameters is refused (ValueError); exactly as
    many fits, with a warning and ``chiSqRed``/``MSE``/``obsVar``/AIC/BIC/logLik NaN.
    Zero-weight points are not observations: they are left out of ``nPoints``,
    the dof and every metric (their residuals are still returned). A free
    start on a bound is moved just inside it (``fit_simplex.nudge_inside``).
    ``max_iter_per_param`` x free parameters is the iteration budget unless
    ``max_iter`` is given (default 5000, so omitting it changes nothing).
    ``obsVar`` is the per-point observation variance ``s²/wᵢ`` of a weighted
    fit (``None`` unweighted; ``inf`` at zero weight) -- what a prediction
    band adds at that point. ``legacy_metrics`` reproduces the statistics of
    results saved before 2026-11 (``RMSE = √(Σw r²/n)``, AIC without the
    ``Σ ln w`` term) for recomputing such a result without silently changing
    what its numbers mean.
    """
    if covariance not in COVARIANCE_METHODS:
        raise ValueError(f"covariance must be one of {COVARIANCE_METHODS}, got {covariance!r}")
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    m = len(p0)
    n = xv.size
    # `rmse = sqrt(ss_res / n)` below is a plain-Python float/int division, so
    # n == 0 raises ZeroDivisionError rather than yielding nan the way the
    # neighbouring numpy divisions do -> unhandled HTTP 500 from /fitting/fit
    # and /fitting/equation/fit (neither `x`/`y` list has a pydantic
    # min_length, and passing an explicit `p0` skips auto_guess, so empty
    # arrays reach here). The sibling `/fitting/scan` already guards the same
    # degenerate case in `fit_scan.scan_models`; this carries it to the
    # shared fitter so every caller inherits it.
    if n == 0:
        raise ValueError("need at least one data point to fit")
    if n != yv.size:
        raise ValueError(f"x and y must be the same length (got {n} and {yv.size})")
    lb = np.array(lower if lower is not None else [-math.inf] * m, dtype=float)
    ub = np.array(upper if upper is not None else [math.inf] * m, dtype=float)
    fixed_mask = np.array(fixed if fixed is not None else [False] * m, dtype=bool)
    w = np.asarray(weights, dtype=float).ravel() if weights is not None else np.ones(n)
    if w.size != n:
        raise ValueError(f"weights must have {n} entries (one per point), got {w.size}")
    if not bool(np.all(np.isfinite(w))) or bool(np.any(w < 0)) or not bool(np.any(w > 0)):
        raise ValueError("weights must be finite, >= 0 and not all zero")
    sqrt_w = np.sqrt(w)

    free_idx = [k for k in range(m) if not fixed_mask[k]]
    n_free = len(free_idx)
    # More free parameters than points is under-determined, not a fit: refuse it
    # here so every route and batch path inherits it. Exactly as many fits (an
    # interpolation) but is flagged below, with its statistics withheld.
    n_used = int(np.count_nonzero(w > 0))
    if n_used < n_free:
        raise ValueError(
            f"{n_free} parameters need at least {n_free} points; {n_used} are selected"
        )
    if max_iter is None:
        # Default 5000 per free parameter; ``max_iter_per_param`` rescales it
        # (Preferences ▸ Fitting). An explicit ``max_iter`` still wins.
        max_iter = (5000 if max_iter_per_param is None else max_iter_per_param) * max(n_free, 1)
    p0_arr: NDArray[np.float64] = nudge_inside(
        np.asarray(np.clip(np.array(p0, dtype=float), lb, ub), dtype=float), lb, ub, free_idx
    )

    def from_free(p_free: NDArray[np.float64]) -> NDArray[np.float64]:
        pb = p0_arr.copy()
        for j, k in enumerate(free_idx):
            pb[k] = _free_to_bound(float(p_free[j]), lb[k], ub[k])
        return pb

    n_calls = [0]  # residual calls of the fit: the classification's budget

    def resid_bound(pb: NDArray[np.float64]) -> NDArray[np.float64]:
        n_calls[0] += 1
        return np.asarray((yv - model_fcn(xv, pb)) * sqrt_w, dtype=float)

    def cost_bound(pb: NDArray[np.float64]) -> float:
        # A model undefined at pb (NaN/inf: a negative Voigt width, log of a
        # negative) is a wall, not a number Nelder-Mead may sort arbitrarily.
        # A model that RAISES outside its domain (a plugin's, a ValueError from
        # a shape function) is the same wall: the fit must go around it.
        try:
            with np.errstate(over="ignore", invalid="ignore"):
                val = float(np.sum(resid_bound(pb) ** 2))
        except (ValueError, ArithmeticError):
            return math.inf
        return val if math.isfinite(val) else math.inf

    raw0 = np.array([_bound_to_free(p0_arr[k], lb[k], ub[k]) for k in free_idx])
    transformed = [bool(lb[k] > -math.inf or ub[k] < math.inf) for k in free_idx]
    # The optimiser works in units of each start's magnitude when that is far
    # from 1 (fit_simplex.solver_scales), so its tolerances mean something.
    unit = solver_scales(raw0, transformed)
    p_free0 = raw0 / unit

    def cost(p_free: NDArray[np.float64]) -> float:
        return cost_bound(from_free(p_free * unit))

    # Explicit simplex: scipy's default except near-zero TRANSFORMED
    # coordinates (a start at lo + 1 maps to ~2e-16), see fit_simplex.
    simplex = initial_simplex(p_free0, transformed) if n_free > 0 else np.empty((0, 0))
    if n_free > 0 and not any(math.isfinite(cost(v)) for v in simplex):
        # Undefined at the start AND all around it: every vertex is a wall, so
        # there is nothing to descend. Reported below (exitFlag 0 + warning).
        x_opt = p_free0
        exit_flag, n_iter = 0, 0
    elif n_free > 0:
        fatol = function_tolerance(tol_fun * tolerance_factor(yv, w), cost(p_free0))
        x_opt, unit, done, n_iter, _ = simplex_search(
            lambda raw: cost_bound(from_free(raw)), raw0, transformed,
            max_iter=max_iter, max_fev=max_iter * 2, tol_x=tol_x, fatol=fatol,
        )  # fmt: skip
        exit_flag = 1 if done else 0
    else:
        x_opt = p_free0
        exit_flag, n_iter = 1, 0

    p_opt = from_free(x_opt * unit)
    y_scale = float(np.linalg.norm(yv * sqrt_w))

    mean_y = float(np.sum(w * yv) / np.sum(w))
    flat_cost = float(np.sum(w * (yv - mean_y) ** 2)) * (1 - 1e-6)

    def structural(pb: NDArray[np.float64], jac_at: NDArray[np.float64]) -> bool:
        between = between_jacobian([(model_fcn, xv)], pb, free_idx, lb, ub, jac_at)
        return cancels_between_samples(jac_at, between)

    def search(start: NDArray[np.float64]) -> tuple[NDArray[np.float64], bool]:
        nonlocal n_iter
        raw = np.array([_bound_to_free(float(start[k]), lb[k], ub[k]) for k in free_idx])
        again, unit2, done, more, _ = simplex_search(
            lambda v: cost_bound(from_free(v)), raw, transformed,
            max_iter=max_iter, max_fev=max_iter * 2, tol_x=tol_x, fatol=fatol,
        )  # fmt: skip
        n_iter += more
        return from_free(again * unit2), done

    if exit_flag == 1 and n_free > 0:
        # A collapsed simplex also "converges": finish the job if the
        # linearised problem says the cost can still fall (fit_polish).
        polished, done = finish(resid_bound, p_opt, free_idx, lb, ub, y_scale,
                                structural, search, flat_cost)
        exit_flag = 1 if done else 0
        if not np.array_equal(polished, p_opt):
            p_opt = polished
            x_opt = np.array(
                [_bound_to_free(float(p_opt[k]), lb[k], ub[k]) for k in free_idx]) / unit
    # x far from zero makes the columns look dependent: look closer (fit_conditioning).
    offset = n_free > 0 and large_offset(xv[w > 0])
    refined: tuple[NDArray[np.float64], float] | None = None
    if offset:
        p_new, refined, done = refine_offset(resid_bound, p_opt, free_idx, lb, ub, y_scale)
        if done:
            exit_flag = 1
            if not np.array_equal(p_new, p_opt):
                p_opt = p_new
                x_opt = np.array([_bound_to_free(float(p_opt[k]), lb[k], ub[k])
                                  for k in free_idx]) / unit
    y_fit = np.asarray(model_fcn(xv, p_opt), dtype=float)
    residuals = yv - y_fit
    metrics = fit_metrics(residuals, n_free, None if weights is None else w,
                          legacy=legacy_metrics)
    n_obs = int(metrics["n"])  # points with a non-zero weight
    w_mean = float(np.sum(w * yv) / np.sum(w))
    ss_tot = float(np.sum(w * (yv - w_mean) ** 2))
    varies = ss_tot > negligible_ss(yv * sqrt_w)  # constant data: the old eps floor
    r2 = 1 - metrics["chiSq"] / (ss_tot if varies else max(ss_tot, _EPS))
    dof = n_obs - n_free
    chi_sq_red = float(metrics["chiSqRed"])
    # Error scaling (Origin "Scale Error with sqrt(Reduced Chi-Sqr)"): always
    # on for an unweighted fit -- there is no other variance estimate.
    scaled = scale_errors or weights is None
    s2 = chi_sq_red if scaled else 1.0
    est = calc_errors and n_free > 0 and dof > 0
    jac, tol = None, RANK_TOL
    if refined is not None:
        jac, tol = refined
    elif n_free and (calc_errors or classify_redundancy):
        try:
            jac = residual_jacobian(resid_bound, p_opt, free_idx, lb, ub, y_scale)
        except (ValueError, ArithmeticError):  # a model undefined beside the solution
            jac = None
    err_jtj, cov_jtj = _jtj_errors(jac if est else None, free_idx, m, s2)
    # The Hessian costs O(n_free^2) model evaluations: always run when it is
    # the selected method, otherwise only as a cheap side-by-side (<= 20 free).
    est_hess = est and (covariance == "hessian" or n_free <= _HESSIAN_SIDE_MAX)
    err_hess, cov_hess = _hessian_errors(cost, x_opt, unit, free_idx, lb, ub, m, s2, est_hess)
    errors, covar = (err_jtj, cov_jtj) if covariance == "jtj" else (err_hess, cov_hess)

    warnings: list[str] = []
    if not bool(np.all(np.isfinite(y_fit[w > 0]))):
        warnings.append(
            "the model is undefined (NaN or infinite) at the fitted parameters -- check the "
            "start values and bounds (e.g. a negative width)"
        )
    for k in stalled_parameters(cost_bound, p_opt, p0_arr, lb, ub, free_idx) if n_free else []:
        warnings.append(
            f"parameter {k + 1} never moved from its start value {p0_arr[k]:.6g} although the "
            "fit residual still falls along it; the optimizer stalled -- try another "
            "start value"
        )
    if n_free > 0 and math.isfinite(r2) and r2 < -1e-13 and varies:  # not round-off
        # Worse than a horizontal line through the mean: the simplex settled
        # in a degenerate solution (typically a peak collapsed between two
        # samples, far from the data's peak). "Converged" would be a lie.
        warnings.append(
            "the fit is worse than a constant (R² < 0): it settled in a degenerate solution "
            "-- try Auto-guess or better start values"
        )
    redundant: list[str] = []
    if jac is not None and rank_deficient(jac, tol):
        if not warnings and classify_redundancy:
            redundant = redundant_parameters(
                resid_bound, p_opt, free_idx, lb, ub, y_scale, jac, p0_arr,
                param_names or [f"parameter {k + 1}" for k in range(m)],
                generic=shifted_residual([(model_fcn, xv)], [sqrt_w]) if offset else None,
                budget=n_calls[0], tol=tol)
        if not redundant:
            warnings.append(UNDETERMINED_WARNING)
            if offset:
                warnings.append(OFFSET_NOTE)
        elif est:  # errors from the determined subspace; NaN where undetermined
            err_jtj, cov_jtj = determined_errors(jac, free_idx, m, s2, tol)
            err_hess, cov_hess = err_jtj, cov_jtj  # a singular Hessian says nothing
            errors, covar = err_jtj, cov_jtj
    elif refined is not None:  # nor does a Hessian differenced on offset x
        err_hess, cov_hess = err_jtj, cov_jtj
        errors, covar = err_jtj, cov_jtj
    if warnings:
        exit_flag = 0  # never report a stalled or degenerate fit as converged
    warnings += redundant
    if n_free > 0 and dof == 0:
        # Exactly determined: no variance estimate exists, so report none (NaN
        # reaches the wire as null) rather than a 0 that reads as a perfect fit.
        warnings.append(
            "exactly determined: no degrees of freedom, so no uncertainties or goodness of fit"
        )
        nan = math.nan
        chi_sq_red = s2 = nan
        for key in ("AIC", "AICc", "BIC", "logLik"):
            metrics[key] = nan

    return {
        "params": p_opt,
        "errors": errors,
        "covar": covar,
        "errorsJtj": err_jtj,
        "errorsHessian": err_hess,
        "covariance": covariance,
        "errorsScaled": scaled,
        "residuals": residuals,
        "yFit": y_fit,
        "R2": r2,
        "chiSqRed": chi_sq_red,
        "chiSq": metrics["chiSq"],
        "SSR": metrics["SSR"],
        "RMSE": metrics["RMSE"],
        # Observation variance at a typical point, in y units squared: what a
        # prediction band adds to the curve's own variance (calc.fit_stats.
        # fit_bands). Unweighted: SSR/dof. Weighted: s2 * mean(1/w), i.e. the
        # mean per-point sigma^2 (times the reduced chi^2 when scaled).
        "MSE": s2 * float(np.mean(1.0 / w[w > 0])) if weights is not None else chi_sq_red,
        "obsVar": None if weights is None else observation_variance(w, s2),
        "AIC": metrics["AIC"],
        "AICc": metrics["AICc"],
        "BIC": metrics["BIC"],
        "logLik": metrics["logLik"],
        "warnings": warnings,
        "exitFlag": exit_flag,
        "nIter": n_iter,
        "nFree": n_free,
        "nPoints": n_obs,
    }


def observation_variance(w: NDArray[np.float64], s2: float) -> NDArray[np.float64]:
    """Per-point observation variance ``s2 / w`` (``inf`` at zero weight):
    ``curve_fit``'s ``obsVar``. Public so ``/bands`` can rebuild it from the
    fit's weights and ``s2`` when a stored fit was evicted (P4 phase 2)."""
    out = np.full(w.size, math.inf)
    out[w > 0] = s2 / w[w > 0]
    return out


def _jtj_errors(
    jac: NDArray[np.float64] | None, free_idx: list[int], m: int, s2: float
) -> tuple[NDArray[np.float64], NDArray[np.float64] | None]:
    """Origin/scipy errors: ``(JᵀWJ)⁻¹·s2`` in the bounded parameters."""
    errors = np.full(m, np.nan)
    cov_free = None if jac is None else jtj_covariance(jac, s2)
    if cov_free is None:
        return errors, None
    covar = np.zeros((m, m))
    covar[np.ix_(free_idx, free_idx)] = cov_free
    errors[free_idx] = np.sqrt(np.diag(cov_free))
    return errors, covar


def _hessian_errors(
    cost: Callable[[NDArray[np.float64]], float],
    x_opt: NDArray[np.float64],
    unit: NDArray[np.float64],
    free_idx: list[int],
    lb: NDArray[np.float64],
    ub: NDArray[np.float64],
    m: int,
    s2: float,
    estimate: bool,
) -> tuple[NDArray[np.float64], NDArray[np.float64] | None]:
    """MATLAB curveFit errors: free-space Hessian of the SSR, mapped back."""
    errors = np.full(m, np.nan)
    if not estimate:
        return errors, None
    # ``cost`` and ``x_opt`` are in solver units: chain rule through ``unit``.
    bjac = unit * np.array([_bound_jacobian(float(x_opt[j] * unit[j]), lb[k], ub[k])
                            for j, k in enumerate(free_idx)])
    cov_free = hessian_covariance(_numerical_hessian(cost, x_opt), s2, bjac)
    if cov_free is None:
        return errors, None
    covar = np.zeros((m, m))
    covar[np.ix_(free_idx, free_idx)] = cov_free
    errors[free_idx] = np.sqrt(np.diag(cov_free))
    return errors, covar
