"""Fit-quality statistics: model comparison, residual diagnostics, error bands.

Ports of fitting.fitCompare / residualDiagnostics / fitBands. Pure calc layer,
all closed-form. The F-test p-value uses the regularized incomplete beta
(scipy.special.betainc). ``fit_bands`` takes its Student-t quantile from
``scipy.stats.t.ppf``: MATLAB's Cornish-Fisher approximation (built on a
4.5e-4-accurate normal quantile) was ~2e-4 off, and the band no longer has a
MATLAB golden to stay bit-compatible with (see ``fit_bands``).
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray
from scipy.special import betainc
from scipy.stats import t as student_t

from .fit_difference import band_jacobian
from .fit_metrics import information_criteria, negligible_ss
from .fit_scaling import centred_norm, far_offset
from .moments import excess_kurtosis_g2

__all__ = ["fit_bands", "fit_compare", "observation_variance_on_grid", "residual_diagnostics"]

_EPS = float(np.finfo(float).eps)
_FAR_POINT = 2.0**13  # a one-point grid has no span to compare its x with
_LOST = 0.1  # (bound on) round-off over variance beyond which a band limit is not shown
ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]


def _norm_inv(p: NDArray[np.float64]) -> NDArray[np.float64]:
    """Standard-normal quantile (Abramowitz-Stegun 26.2.23), vectorized."""
    pa = np.asarray(p, dtype=float)
    pk = np.where(pa > 0.5, 1 - pa, pa)
    t = np.sqrt(-2 * np.log(pk))
    num = 2.515517 + 0.802853 * t + 0.010328 * t**2
    den = 1 + 1.432788 * t + 0.189269 * t**2 + 0.001308 * t**3
    approx = t - num / den
    return np.asarray(np.where(pa > 0.5, approx, -approx), dtype=float)


def fit_compare(
    y: ArrayLike,
    residuals: ArrayLike,
    n_params: int,
    *,
    resid_ref: ArrayLike | None = None,
    n_params_ref: float = float("nan"),
    weights: ArrayLike | None = None,
) -> dict[str, Any]:
    """Model-comparison metrics (R2/adjR2/AIC/AICc/BIC + nested F-test). Port of fitCompare.

    AIC/AICc/BIC follow ``calc.fit_metrics`` -- the SAME definition as
    ``curve_fit``'s (statsmodels' ``-2 llf + 2k``), computed on the weighted
    chi² when the fit's ``weights`` are passed -- so the Diagnostics panel and
    the fit result agree for the same fit (fitting audit, finding 16).
    MATLAB fitCompare used ``n·ln(RSS/n) + 2k``, a constant ``n(1 + ln 2π)``
    lower, on the unweighted RSS; the golden test documents the departure.
    ``rmse`` stays the unweighted ``√(RSS/n)`` in data units. ``adjR2`` uses
    the residual dof ``n - p`` (Origin / statsmodels), not MATLAB's ``n - p - 1``.
    """
    yv = np.asarray(y, dtype=float).ravel()
    res = np.asarray(residuals, dtype=float).ravel()
    wv = None if weights is None else np.asarray(weights, dtype=float).ravel()
    ref_in = None if resid_ref is None else np.asarray(resid_ref, dtype=float).ravel()
    if wv is not None:
        if wv.size != yv.size:
            raise ValueError(
                f"weights must have {yv.size} entries (one per point), got {wv.size}")
        # A zero-weight point was not fitted: it is not an observation here either.
        used = wv > 0
        if ref_in is not None and ref_in.size == yv.size:
            ref_in = ref_in[used]
        yv, res, wv = yv[used], res[used], wv[used]
    n = yv.size
    p = n_params
    w = np.ones(n) if wv is None else wv
    rss = float(np.sum(res**2))
    rmse = math.sqrt(rss / max(n, 1))
    # Weighted sums when the fit was weighted, so R², the information criteria
    # and the F-test describe the objective that was minimised (curve_fit's R²).
    chi_sq = float(np.sum(w * res**2))
    mean = float(np.sum(w * yv) / np.sum(w)) if n else 0.0
    tss = float(np.sum(w * (yv - mean) ** 2))
    floor = negligible_ss(np.sqrt(w) * yv)  # round-off of the data, not an absolute eps
    exact = chi_sq <= floor

    if tss <= floor:
        r2 = adj_r2 = float("nan")
    else:
        r2 = 1 - chi_sq / tss
        # n - p, with p counting EVERY fitted parameter (intercept included):
        # Origin's NLFit, statsmodels and calc.fit_report. MATLAB fitCompare's
        # n - p - 1 treated p as the non-intercept count; the golden test
        # documents the departure (integration review item 1).
        dof_denom = n - p
        adj_r2 = 1 - (1 - r2) * (n - 1) / dof_denom if dof_denom > 0 else float("nan")

    sum_log_w = 0.0 if wv is None else float(np.sum(np.log(wv)))
    ic = information_criteria(0.0 if exact else chi_sq, n, p, sum_log_w)
    aic, aicc, bic = ic["AIC"], ic["AICc"], ic["BIC"]

    f_stat = f_pvalue = float("nan")
    if ref_in is not None and not math.isnan(n_params_ref):
        p_ref = n_params_ref
        if ref_in.size == n and p_ref < p and p < n:
            chi_ref = float(np.sum(w * ref_in**2))
            df1 = p - p_ref
            df2 = n - p
            if df2 > 0 and not exact:
                f_stat = ((chi_ref - chi_sq) / df1) / (chi_sq / df2)
                x = df2 / (df2 + df1 * f_stat)
                f_pvalue = float(betainc(df2 / 2, df1 / 2, x))
            elif exact:
                f_stat, f_pvalue = float("inf"), 0.0

    return {
        "R2": r2, "adjR2": adj_r2, "aic": aic, "aicc": aicc, "bic": bic,
        "rmse": rmse, "fStat": f_stat, "fPvalue": f_pvalue, "n": n, "p": p,
    }


def residual_diagnostics(residuals: ArrayLike, weights: ArrayLike | None = None) -> dict[str, Any]:
    """Residual diagnostics (QQ/DW/runs/skew/kurtosis; kurtosis is G2). Port of residualDiagnostics.

    With the fit's ``weights``, only the points the fit used (w > 0) count:
    a zero-weight point was not fitted, so its residual is not evidence about
    the fit (integration review item 2; the same rule as ``fit_compare``).
    """
    r = np.asarray(residuals, dtype=float).ravel()
    if weights is not None:
        wv = np.asarray(weights, dtype=float).ravel()
        if wv.size != r.size:
            raise ValueError(f"weights must have {r.size} entries (one per point), got {wv.size}")
        r = r[wv > 0]
    n = r.size
    nan = float("nan")
    if n < 3:
        keys = ["durbinWatson", "runsTestZ", "runsTestP", "nRuns", "nPos", "nNeg",
                "skewness", "kurtosis"]
        return {"qqX": [], "qqY": [], **{k: nan for k in keys}}

    qq_y = np.sort(r)
    idx = np.arange(1, n + 1, dtype=float)
    qq_x = _norm_inv((idx - 0.375) / (n + 0.25))
    durbin_watson = float(np.sum(np.diff(r) ** 2) / np.sum(r**2))

    signs = r >= 0
    n_pos = int(np.sum(signs))
    n_neg = n - n_pos
    n_runs = 1 + int(np.sum(signs[:-1] != signs[1:]))
    if n_pos < 1 or n_neg < 1:
        runs_z = runs_p = nan
    else:
        mu_runs = (2 * n_pos * n_neg) / n + 1
        var_runs = (2 * n_pos * n_neg * (2 * n_pos * n_neg - n)) / (n**2 * (n - 1))
        if var_runs <= 0:
            runs_z = runs_p = nan
        else:
            runs_z = (n_runs - mu_runs) / math.sqrt(var_runs)
            runs_p = 2 * (0.5 * math.erfc(abs(runs_z) / math.sqrt(2)))

    mu = float(np.mean(r))
    s = float(np.std(r))  # population std (ddof=0)
    if float(np.sum((r - mu) ** 2)) <= negligible_ss(r):
        skew = kurt = nan
    else:
        skew = float(np.mean(((r - mu) / s) ** 3))
        # Bias-corrected excess kurtosis G2 (owner decision 2026-11-29),
        # the same function descriptive statistics use; NaN below n = 4.
        kurt = excess_kurtosis_g2(r)

    return {
        "qqX": qq_x, "qqY": qq_y, "durbinWatson": durbin_watson,
        "runsTestZ": runs_z, "runsTestP": runs_p, "nRuns": n_runs,
        "nPos": n_pos, "nNeg": n_neg, "skewness": skew, "kurtosis": kurt,
    }


def observation_variance_on_grid(
    x_data: ArrayLike, var_data: ArrayLike, x_grid: ArrayLike
) -> NDArray[np.float64]:
    """Carry a weighted fit's per-point observation variance to a band grid.

    ``var_data[i]`` is the variance of the observation at ``x_data[i]``
    (``curve_fit``'s ``obsVar`` = ``s²/wᵢ``; for an error-column fit the
    squared error bar, times the reduced chi² when errors are scaled). The
    fit knows that variance only AT the data points, so the band needs an
    assumption everywhere else, and this is it:

    * between data points the variance is linearly interpolated in x;
    * outside the data range it is held at the nearest end point's value (no
      extrapolation of an error model the data cannot support);
    * where several data points share one x, the grid there gets their mean
      variance (one band value per x); zero-weight points (infinite
      variance) are not observations and are skipped.

    When the grid IS the fitted x, row for row (the result worksheet's
    prediction columns), each row gets its OWN variance, repeated x
    included — what statsmodels' ``get_prediction(..., weights=w)`` gives
    at the data. Elsewhere a grid point at a distinct data x gets exactly
    that point's variance.
    """
    xd = np.asarray(x_data, dtype=float).ravel()
    vd = np.asarray(var_data, dtype=float).ravel()
    xg = np.asarray(x_grid, dtype=float).ravel()
    if xd.size != vd.size:
        raise ValueError("x_data and var_data must be the same length")
    if xg.size == xd.size and bool(np.array_equal(xg, xd, equal_nan=True)):
        return np.where(np.isfinite(vd) & (vd >= 0), vd, np.nan)
    ok = np.isfinite(xd) & np.isfinite(vd) & (vd >= 0)
    if not bool(np.any(ok)):
        return np.full(xg.size, np.nan)
    ux, inv = np.unique(xd[ok], return_inverse=True)
    mean_v = np.bincount(inv, weights=vd[ok]) / np.bincount(inv)
    return np.asarray(np.interp(xg, ux, mean_v), dtype=float)


def _large_baseline(y: NDArray[np.float64]) -> bool:
    """Whether ``y`` lies further than 2^11 of its spreads from zero, as in ``step_rules``."""
    used = y[np.isfinite(y)]
    centred = centred_norm(used, np.ones(used.size))
    return 0 < 2.0**11 * centred < float(np.linalg.norm(used))


def fit_bands(
    x_grid: ArrayLike,
    model_fcn: ModelFn,
    params: ArrayLike,
    covar: ArrayLike | None,
    n_points: int,
    n_free: int,
    *,
    level: float = 0.95,
    mse: float | ArrayLike | None = None,
) -> dict[str, Any]:
    """Confidence + prediction bands from a fit (numerical Jacobian). Port of
    fitBands, with two latent MATLAB bugs fixed (docs/fitting_statistics.md):

    * prediction variance = ``var_ci + mse``, where ``mse`` is the variance
      of a NEW observation: one number for an unweighted fit (``curve_fit``'s
      ``MSE`` = the reduced chi²), or one value PER GRID POINT for a weighted
      fit, whose observations do not share a variance (``s²/wᵢ``; see
      ``observation_variance_on_grid`` for how ``curve_fit``'s ``obsVar`` is
      carried from the data points to the grid). MATLAB used
      ``Σ var_ci / tr(JᵀJ)`` -- a curve-variance average, not the residual
      scatter -- which made the band ~7x too narrow. ``mse=None`` (unknown)
      returns NaN prediction limits rather than a wrong band.
    * the Student-t quantile uses the residual dof ``n_points - n_free``;
      MATLAB used ``n_free`` (3 dof for a Gaussian: a CI ~1.6x too wide).

    A step too wide for the model (a position far from zero, a tiny parameter) is
    replaced (``fit_difference.band_jacobian``). Far from x = 0 a limit that may be
    only round-off is NaN.

    Both now match statsmodels ``get_prediction`` (linear) and the delta
    method on scipy's ``pcov`` (nonlinear).
    """
    xg = np.asarray(x_grid, dtype=float).ravel()
    pp = np.asarray(params, dtype=float).ravel()
    m, p_count = xg.size, pp.size
    nan_col = np.full(m, np.nan)

    cov = np.asarray(covar, dtype=float) if covar is not None else np.zeros((0, 0))
    if cov.shape != (p_count, p_count):
        return {"yFit": np.asarray(model_fcn(xg, pp), dtype=float), "ciLo": nan_col,
                "ciHi": nan_col, "piLo": nan_col, "piHi": nan_col, "level": level}
    try:
        # Positive SEMI-definite is enough: a held parameter's row/column is 0.
        np.linalg.cholesky(cov + np.eye(p_count) * _EPS * max(float(np.max(np.abs(cov))), _EPS))
    except np.linalg.LinAlgError:
        return {"yFit": np.asarray(model_fcn(xg, pp), dtype=float), "ciLo": nan_col,
                "ciHi": nan_col, "piLo": nan_col, "piHi": nan_col, "level": level}

    y_fit = np.asarray(model_fcn(xg, pp), dtype=float)
    steps = np.maximum(np.abs(pp) * 1e-7, 1e-10)
    sigma = np.sqrt(np.maximum(np.diag(cov), 0.0))

    def variance(dp: NDArray[np.float64]) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
        jac = np.zeros((m, p_count))
        for j in range(p_count):
            p_plus = pp.copy()
            p_plus[j] += dp[j]
            jac[:, j] = (np.asarray(model_fcn(xg, p_plus), dtype=float) - y_fit) / dp[j]
        jac = band_jacobian(lambda p: np.asarray(model_fcn(xg, p), dtype=float), xg, pp,
                            sigma, y_fit, dp, jac)
        return np.maximum(np.sum((jac @ cov) * jac, axis=1), 0.0), jac

    if _large_baseline(y_fit):
        # A step of 1e-7 of a position near 0 drowns in the round-off of the baseline.
        wider = np.maximum(steps, sigma / 1024)
        try:
            var_ci, jac = variance(wider)
            steps = wider
        except (ValueError, ArithmeticError):  # a strict model: the ordinary steps
            var_ci, jac = variance(steps)
    else:
        var_ci, jac = variance(steps)
    # Far from x = 0 the terms cancel; a width that may be their round-off, or that
    # another difference step does not reproduce, is unknown.
    noise = np.zeros(m)
    seen = np.unique(xg[np.isfinite(xg)])
    if far_offset(xg) or (seen.size == 1 and abs(seen[0]) > _FAR_POINT):
        noise = _EPS * np.sum((np.abs(jac) @ np.abs(cov)) * np.abs(jac), axis=1)
        # Whether two steps agree at one point is chance: the worst point speaks for all.
        change = np.abs(variance(0.6 * steps)[0] - var_ci)
        noise = np.maximum(noise, np.max(change[np.isfinite(change)], initial=0.0))
    lost = ~(noise <= _LOST * var_ci)
    t_crit = float(student_t.ppf(1 - (1 - level) / 2, max(n_points - n_free, 1)))
    half_ci = t_crit * np.where(lost, np.nan, np.sqrt(var_ci))
    if mse is None:
        pi_lo, pi_hi = nan_col, nan_col
    else:
        obs = np.asarray(mse, dtype=float)
        if obs.ndim > 0 and obs.shape != (m,):
            raise ValueError(f"a per-point mse needs one value per grid point ({m})")
        # A point whose observation variance is unknown or invalid has no
        # prediction limit (NaN), never a made-up one.
        obs_ok = np.where(np.isfinite(obs) & (obs >= 0), obs, np.nan) * np.ones(m)
        half_pi = t_crit * np.sqrt(var_ci + obs_ok)
        half_pi[~(noise <= _LOST * (var_ci + obs_ok))] = np.nan
        pi_lo, pi_hi = y_fit - half_pi, y_fit + half_pi

    return {
        "yFit": y_fit,
        "ciLo": y_fit - half_ci, "ciHi": y_fit + half_ci,
        "piLo": pi_lo, "piHi": pi_hi,
        "level": level,
    }
