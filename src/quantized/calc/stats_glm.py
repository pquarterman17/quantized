"""Generalized Linear Models: logistic and Poisson regression with inference.

GAP_PLAN #30 (stats extra) — GLM via statsmodels (BSD-3). Result-dict shapes
match ``stats_multivar.multiple_regression`` so downstream code (routes, report
sheets) treats linear/logistic/Poisson alike. Rows with any non-finite value
are dropped (listwise deletion). Requires ``pip install quantized-lab[stats]``.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

from quantized.extras_hint import install_hint
from quantized.heavy_import import heavy_imports

__all__ = ["logistic_regression", "poisson_regression"]

_EPS = float(np.finfo(float).tiny)


def _check_statsmodels() -> None:
    """Raise a clear error if statsmodels is not installed."""
    try:
        with heavy_imports("statsmodels"):
            import statsmodels  # noqa: F401
    except ImportError as exc:
        raise RuntimeError(
            f"GLM methods require statsmodels, which is missing. {install_hint('stats')}"
        ) from exc


def _as_matrix(columns: list[NDArray[np.float64]] | NDArray[np.float64]) -> NDArray[np.float64]:
    """Stack same-length 1-D columns into an (n, k) matrix (validates lengths)."""
    if isinstance(columns, np.ndarray) and columns.ndim == 2:
        return np.asarray(columns, dtype=float)
    cols = [np.asarray(c, dtype=float).ravel() for c in columns]
    if len(cols) < 1:
        raise ValueError("need at least one column")
    n = cols[0].size
    if any(c.size != n for c in cols):
        raise ValueError("all columns must have the same length")
    return np.column_stack(cols)


def _binomial_deviance(y: NDArray[np.float64], mu: NDArray[np.float64]) -> float:
    """Bernoulli/binomial deviance: D = 2·Σ[y·log(y/μ) + (1-y)·log((1-y)/(1-μ))].

    ``statsmodels``' discrete-choice ``LogitResults`` does not expose a
    ``.deviance`` scalar (only per-observation ``resid_dev``), unlike the
    ``genmod.GLM`` family models — compute it directly from the standard
    formula (matches ``sm.GLM(..., family=Binomial()).deviance`` exactly).
    """
    with np.errstate(divide="ignore", invalid="ignore"):
        t1 = np.where(y > 0, y * np.log(y / mu), 0.0)
        t2 = np.where(y < 1, (1.0 - y) * np.log((1.0 - y) / (1.0 - mu)), 0.0)
    return float(2.0 * np.sum(t1 + t2))


def _poisson_deviance(y: NDArray[np.float64], mu: NDArray[np.float64]) -> float:
    """Poisson deviance: D = 2·Σ[y·log(y/μ) - (y - μ)].

    ``statsmodels``' discrete-choice ``PoissonResults`` does not expose a
    ``.deviance`` scalar — compute it directly (matches
    ``sm.GLM(..., family=Poisson()).deviance`` exactly).
    """
    with np.errstate(divide="ignore", invalid="ignore"):
        term = np.where(y > 0, y * np.log(y / mu), 0.0)
    return float(2.0 * np.sum(term - (y - mu)))


def _fit_mle(
    model_cls: Any, sm: Any, xmat0: NDArray[np.float64], yv: NDArray[np.float64]
) -> tuple[Any, NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Maximum-likelihood fit on standardised predictors, mapped back.

    Returns ``(result, coeffs, se, X)`` with ``X`` the standardised design.
    Refuses (``ValueError``) what has no finite, identified estimate: a
    constant or collinear predictor, and a fit that does not converge (the
    usual cause is separation, where a coefficient runs off to infinity and
    the reported numbers are wherever the iteration happened to stop).
    Standardising matters: on raw predictors of large magnitude the solver
    returned NaN or failed although the estimate exists.
    """
    mean = np.asarray(xmat0.mean(axis=0), dtype=float)
    sd = np.asarray(xmat0.std(axis=0), dtype=float)
    if np.any(np.ptp(xmat0, axis=0) == 0.0):
        raise ValueError("a predictor is constant in the complete rows; remove it")
    z = np.asarray((xmat0 - mean) / sd, dtype=float)
    xmat = np.column_stack([np.ones(yv.size), z])
    if np.linalg.matrix_rank(xmat) < xmat.shape[1]:
        raise ValueError("the predictors are collinear; remove one that duplicates the others")
    result = model_cls(yv, xmat).fit(disp=0, maxiter=100)
    params = np.asarray(result.params, dtype=float)
    cov = np.asarray(result.cov_params(), dtype=float)
    if not (result.mle_retvals.get("converged") and np.all(np.isfinite(params))
            and np.all(np.isfinite(cov))):
        raise ValueError(
            "the fit did not converge: the predictors probably separate the outcomes "
            "(perfectly or nearly), so no finite maximum-likelihood estimate exists"
        )
    # b0 = a0 - sum(a_j mean_j / sd_j), b_j = a_j / sd_j
    back = np.diag(np.concatenate([[1.0], 1.0 / sd]))
    back[0, 1:] = -mean / sd
    coeffs = np.asarray(back @ params, dtype=float)
    se = np.sqrt(np.clip(np.diag(back @ cov @ back.T), 0.0, None))
    return result, coeffs, np.asarray(se, dtype=float), xmat


def _wald(
    coeffs: NDArray[np.float64], se: NDArray[np.float64], alpha: float
) -> tuple[NDArray[np.float64], NDArray[np.float64], NDArray[np.float64], NDArray[np.float64]]:
    """Wald z, two-sided p, and the ``1 - alpha`` interval."""
    if not 0.0 < alpha < 1.0:
        raise ValueError("alpha must be between 0 and 1")
    z = np.asarray(coeffs / se, dtype=float)
    p = np.asarray(2.0 * sps.norm.sf(np.abs(z)), dtype=float)
    half = float(sps.norm.isf(alpha / 2.0)) * se
    return z, p, np.asarray(coeffs - half), np.asarray(coeffs + half)


def logistic_regression(
    predictors: list[NDArray[np.float64]] | NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Logistic regression ``logit(p) = b0 + b1·x1 + … + bk·xk`` with inference.

    ``y`` must be binary (0/1). ``predictors`` is a list of k same-length
    columns (or an (n, k) matrix); the intercept is always included. Returns
    coefficients (intercept first), standard errors, z-stats/p-values, ``1 - alpha``
    confidence intervals, AIC, and deviance — same key vocabulary as
    ``multiple_regression``. Rows containing any non-finite value are dropped
    (listwise deletion).

    Reference: logistic GLM via statsmodels ``Logit(...).fit(disp=0)``
    (Newton-Raphson IRLS).
    """
    _check_statsmodels()
    with heavy_imports("statsmodels.api"):
        import statsmodels.api as sm

    xmat0 = _as_matrix(predictors)
    yv = np.asarray(y, dtype=float).ravel()
    if yv.size != xmat0.shape[0]:
        raise ValueError(f"y length {yv.size} != predictor length {xmat0.shape[0]}")

    # Listwise NaN deletion
    keep = np.isfinite(yv) & np.all(np.isfinite(xmat0), axis=1)
    xmat0, yv = xmat0[keep], yv[keep]
    n, k = xmat0.shape

    if n < k + 2:
        raise ValueError(f"need at least {k + 2} complete rows for {k} predictors")

    # Check binary
    unique_y = np.unique(yv)
    is_binary = (
        np.array_equal(unique_y, [0.0, 1.0])
        or np.array_equal(unique_y, [0.0])
        or np.array_equal(unique_y, [1.0])
    )
    if not is_binary:
        raise ValueError("logistic regression requires binary y (0/1)")

    if unique_y.size < 2:
        raise ValueError("logistic regression needs both outcomes (0 and 1)")

    result, coeffs, se, xmat = _fit_mle(sm.Logit, sm, xmat0, yv)
    z_stats, p_values, ci_low, ci_high = _wald(coeffs, se, alpha)

    # Predictions for pseudo-R²
    y_pred = np.asarray(result.predict(xmat), dtype=float)

    # McFadden's pseudo-R² = 1 - (LL_full / LL_null)
    null_model = sm.Logit(yv, sm.add_constant(np.ones(n))).fit(disp=0)
    ll_full = float(result.llf)
    ll_null = float(null_model.llf)
    # ll_null is a log-likelihood (log of a probability mass ≤ 1), so it is
    # always ≤ 0 — guard the magnitude while preserving sign. `max(ll_null,
    # _EPS)` (the previous form) picks the tiny *positive* _EPS whenever
    # ll_null is negative (virtually always), which inverts the sign of the
    # ratio and silently saturates pseudoR2 to 1.0 for every non-degenerate
    # fit — verified against the McFadden pseudo-R² statsmodels itself
    # reports (0.374 on the spector logistic reference case).
    ll_null_safe = -max(abs(ll_null), _EPS)
    pseudo_r2 = 1.0 - (ll_full / ll_null_safe)

    return {
        "coeffs": coeffs,  # intercept first
        "se": se,
        "zStats": z_stats,
        "pValues": p_values,
        "ciLow": ci_low,
        "ciHigh": ci_high,
        "pseudoR2": float(np.clip(pseudo_r2, 0.0, 1.0)),
        "AIC": float(result.aic),
        "deviance": _binomial_deviance(yv, y_pred),
        "yPred": y_pred,
        "N": n,
        "alpha": alpha,
    }


def poisson_regression(
    predictors: list[NDArray[np.float64]] | NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Poisson regression ``log(μ) = b0 + b1·x1 + … + bk·xk`` with inference.

    ``y`` must be non-negative integers (counts). ``predictors`` is a list of
    k same-length columns (or an (n, k) matrix); the intercept is always
    included. Returns coefficients (intercept first), standard errors,
    z-stats/p-values, ``1 - alpha`` confidence intervals, AIC, and deviance — same key
    vocabulary as ``multiple_regression``. Rows containing any non-finite
    value are dropped (listwise deletion).

    Reference: Poisson GLM via statsmodels ``Poisson(...).fit(disp=0)``
    (Fisher scoring / IRLS).
    """
    _check_statsmodels()
    with heavy_imports("statsmodels.api"):
        import statsmodels.api as sm

    xmat0 = _as_matrix(predictors)
    yv = np.asarray(y, dtype=float).ravel()
    if yv.size != xmat0.shape[0]:
        raise ValueError(f"y length {yv.size} != predictor length {xmat0.shape[0]}")

    # Listwise NaN deletion
    keep = np.isfinite(yv) & np.all(np.isfinite(xmat0), axis=1)
    xmat0, yv = xmat0[keep], yv[keep]
    n, k = xmat0.shape

    if n < k + 2:
        raise ValueError(f"need at least {k + 2} complete rows for {k} predictors")

    # Check non-negative counts
    if np.any(yv < 0.0) or not np.allclose(yv, np.round(yv)):
        raise ValueError("Poisson regression requires non-negative integer y")

    if not np.any(yv > 0):
        raise ValueError("every count is zero; there is no rate to model")

    result, coeffs, se, xmat = _fit_mle(sm.Poisson, sm, xmat0, yv)
    z_stats, p_values, ci_low, ci_high = _wald(coeffs, se, alpha)

    # Predictions
    y_pred = np.asarray(result.predict(xmat), dtype=float)

    # McFadden's pseudo-R²
    null_model = sm.Poisson(yv, sm.add_constant(np.ones(n))).fit(disp=0)
    ll_full = float(result.llf)
    ll_null = float(null_model.llf)
    # ll_null is a log-likelihood (log of a probability mass ≤ 1), so it is
    # always ≤ 0 — guard the magnitude while preserving sign. `max(ll_null,
    # _EPS)` (the previous form) picks the tiny *positive* _EPS whenever
    # ll_null is negative (virtually always), which inverts the sign of the
    # ratio and silently saturates pseudoR2 to 1.0 for every non-degenerate
    # fit — verified against the McFadden pseudo-R² statsmodels itself
    # reports (0.374 on the spector logistic reference case).
    ll_null_safe = -max(abs(ll_null), _EPS)
    pseudo_r2 = 1.0 - (ll_full / ll_null_safe)

    return {
        "coeffs": coeffs,
        "se": se,
        "zStats": z_stats,
        "pValues": p_values,
        "ciLow": ci_low,
        "ciHigh": ci_high,
        "pseudoR2": float(np.clip(pseudo_r2, 0.0, 1.0)),
        "AIC": float(result.aic),
        "deviance": _poisson_deviance(yv, y_pred),
        "yPred": y_pred,
        "N": n,
        "alpha": alpha,
    }
