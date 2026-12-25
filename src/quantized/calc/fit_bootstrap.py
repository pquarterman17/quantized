"""Bootstrap confidence intervals + MCMC posteriors for curve fits.

ORIGIN_GAP_PLAN #29 — honest uncertainty beyond the asymptotic covariance
Origin reports. ``bootstrap_fit`` resamples (residuals or data pairs) and
refits; ``fit_posterior`` bridges a fit into :func:`calc.mcmc.mcmc_sample`
(Gaussian likelihood at the fit's RMSE noise scale, flat priors within the
bounds). Both are deterministic for a given ``seed``.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.fitting import curve_fit
from quantized.calc.mcmc import _effective_sample_size, _split_r_hat, mcmc_sample

__all__ = ["bootstrap_fit", "fit_posterior"]

ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]
LogPosterior = Callable[[NDArray[np.float64]], float]

# Random-walk acceptance: the band the pilot adapts into, and the wider one
# outside which the returned posterior is flagged.
_ADAPT_BAND = (0.15, 0.5)
_SANE_BAND = (0.1, 0.7)
_PILOT_ROUNDS = 10
_PILOT_STEPS = 300


def _probe_scale(log_posterior: LogPosterior, p: NDArray[np.float64], k: int) -> float:
    """Approximate 1-sigma of parameter ``k`` with the others held: find a step
    that lowers the log-posterior by about half a unit (either side)."""
    best = log_posterior(p)
    h = max(1e-2 * abs(float(p[k])), 1e-6)
    for _ in range(100):
        drops = []
        for sign in (1.0, -1.0):
            q = p.copy()
            q[k] += sign * h
            drops.append(best - log_posterior(q))
        finite = [d for d in drops if np.isfinite(d)]
        drop = max(finite) if finite else np.inf  # a bound blocks one side only
        if drop > 2.0:
            h *= 0.5
        elif drop < 0.1:
            h *= 2.0
        else:
            return float(h / np.sqrt(2.0 * drop))
    return float(h)


def _proposal_factor(
    covar: NDArray[np.float64] | None, log_posterior: LogPosterior, p: NDArray[np.float64],
) -> NDArray[np.float64]:
    """A factor ``L`` with ``L L^T`` near the posterior covariance: the fit's
    asymptotic covariance, correlations kept. Where that is unavailable or
    (numerically) singular -- its variances are then meaningless, not just large
    -- independent steps on probed per-parameter scales."""
    m = p.size
    if covar is not None and np.shape(covar) == (m, m):
        cov = np.asarray(covar, dtype=float)
        var = np.diag(cov)
        if np.all(np.isfinite(cov)) and np.all(var > 0):
            sd = np.sqrt(var)
            corr = cov / np.outer(sd, sd)
            if float(np.linalg.eigvalsh(corr)[0]) > 1e-10:
                return np.asarray(sd[:, None] * np.linalg.cholesky(corr), dtype=float)
    return np.asarray(np.diag([_probe_scale(log_posterior, p, k) for k in range(m)]), dtype=float)


def bootstrap_fit(
    x: ArrayLike,
    y: ArrayLike,
    model_fcn: ModelFn,
    p0: Sequence[float],
    *,
    n_boot: int = 500,
    method: str = "residual",
    seed: int = 0,
    alpha: float = 0.05,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    return_samples: bool = False,
    on_replicate: Callable[[int, int], None] | None = None,
) -> dict[str, Any]:
    """Bootstrap parameter uncertainty for a :func:`calc.fitting.curve_fit`.

    ``method='residual'`` resamples the base fit's residuals onto its fitted
    curve (fixed design — right when x is set by the instrument);
    ``'pairs'`` resamples (x, y) rows (robust to heteroscedasticity).
    Each replicate refits starting from the base parameters; failed refits
    are dropped and counted. Returns the base fit plus per-parameter
    bootstrap SEs and percentile (1-alpha) CIs.

    ``return_samples=True`` additionally returns the full bootstrap replicate
    matrix as ``boot_samples`` (``[n_kept x P]``) -- opt-in because it can be
    large (``n_boot`` rows) and the summary stats above are usually enough on
    their own; :func:`calc.figure_corner.render_corner_figure` is the main
    consumer, mirroring how :func:`fit_posterior` already returns its chain.

    ``on_replicate(done, n_boot)`` is the job queue's hook: called after each
    replicate (kept or dropped); it may raise to stop the run and never
    changes the numbers.
    """
    if method not in ("residual", "pairs"):
        raise ValueError(f'method must be "residual" or "pairs", got "{method}"')
    if n_boot < 20:
        raise ValueError("n_boot must be >= 20 for meaningful percentiles")
    if not 0 < alpha < 1:
        raise ValueError("alpha must be in (0, 1)")

    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    base = curve_fit(xv, yv, model_fcn, p0, lower=lower, upper=upper)
    params = np.asarray(base["params"], dtype=float)
    y_fit = np.asarray(base["yFit"], dtype=float)
    resid = yv - y_fit
    n = xv.size

    rng = np.random.default_rng(seed)
    boots: list[NDArray[np.float64]] = []
    n_failed = 0
    for done in range(1, n_boot + 1):
        if method == "residual":
            xb = xv
            yb = y_fit + rng.choice(resid, size=n, replace=True)
        else:
            idx = rng.integers(0, n, size=n)
            xb, yb = xv[idx], yv[idx]
        try:
            fit = curve_fit(
                xb, yb, model_fcn, params.tolist(),
                lower=lower, upper=upper, calc_errors=False,
            )
            boots.append(np.asarray(fit["params"], dtype=float))
        except (ValueError, FloatingPointError):
            n_failed += 1
        if on_replicate is not None:
            on_replicate(done, n_boot)
    if len(boots) < n_boot // 2:
        raise ValueError(f"bootstrap unstable: {n_failed}/{n_boot} refits failed")

    bmat = np.vstack(boots)
    lo_q, hi_q = 100.0 * alpha / 2.0, 100.0 * (1.0 - alpha / 2.0)
    out: dict[str, Any] = {
        "params": params,
        "boot_mean": np.asarray(bmat.mean(axis=0), dtype=float),
        "boot_se": np.asarray(bmat.std(axis=0, ddof=1), dtype=float),
        "ciLow": np.asarray(np.percentile(bmat, lo_q, axis=0), dtype=float),
        "ciHigh": np.asarray(np.percentile(bmat, hi_q, axis=0), dtype=float),
        "asymptotic_se": np.asarray(base.get("errors", np.full(params.size, np.nan)),
                                    dtype=float),
        "R2": base["R2"],
        "n_boot": len(boots),
        "n_failed": n_failed,
        "method": method,
        "alpha": alpha,
        "seed": seed,
    }
    if return_samples:
        out["boot_samples"] = bmat
    return out


class PosteriorCancelled(Exception):
    """``abort_check`` asked a running posterior sample to stop."""


def fit_posterior(
    x: ArrayLike,
    y: ArrayLike,
    model_fcn: ModelFn,
    p0: Sequence[float],
    *,
    num_steps: int = 10000,
    burn_in: int = 1000,
    step_scale: float | None = None,
    seed: int = 0,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    fixed: Sequence[bool] | None = None,
    dy: ArrayLike | None = None,
    scale_dy: bool = False,
    progress_callback: Callable[[float], None] | None = None,
    abort_check: Callable[[], bool] | None = None,
) -> dict[str, Any]:
    """MCMC posterior for a curve fit's parameters (Gaussian likelihood).

    Fits first (the chain starts at the optimum), takes the fit RMSE as the
    fixed noise scale -- or ``dy``, the per-point 1-sigma, multiplied by
    ``sqrt(reduced chi^2)`` when ``scale_dy`` -- applies flat priors inside
    [lower, upper], and samples the parameters that are not ``fixed`` with
    :func:`calc.mcmc.mcmc_sample` (random-walk Metropolis). The proposal
    follows the fit's covariance, scaled as that likelihood is (``scale_dy``
    off = absolute sigmas), so each parameter moves on its own scale; its
    overall size starts at ``step_scale`` (default ``2.38/sqrt(k)``) standard
    errors and is adapted by short pilot chains until the acceptance rate is
    usable. Deterministic for a ``seed``.

    Returns the mcmc_sample result (``samples`` in full parameter order) plus
    the base fit params, per-parameter posterior medians / 68% / 95%
    intervals, the free parameters' ``correlation``, ``free`` flags and
    ``warnings`` (the base fit's, plus any about the chain).
    """
    if burn_in >= num_steps:
        raise ValueError("burn_in must be smaller than num_steps")
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    sig_in = None
    if dy is not None:
        sig_in = np.asarray(dy, dtype=float).ravel()
        if sig_in.size != yv.size or not np.all(np.isfinite(sig_in) & (sig_in > 0)):
            raise ValueError("dy needs one positive value per point")
    held = [bool(v) for v in fixed] if fixed is not None else [False] * len(p0)
    base = curve_fit(
        xv, yv, model_fcn, p0, lower=lower, upper=upper, fixed=held,
        weights=None if sig_in is None else 1.0 / sig_in**2,
        # The covariance must match the likelihood below: absolute sigmas unless scaled.
        scale_errors=scale_dy or sig_in is None)
    params = np.asarray(base["params"], dtype=float)
    m = params.size
    free = [i for i in range(m) if not held[i]]
    if not free:
        raise ValueError("every parameter is held; there is nothing to sample")
    sigma: float | NDArray[np.float64] = max(float(base["RMSE"]), 1e-300)
    if sig_in is not None:
        chi = float(base["chiSqRed"])
        sigma = sig_in * (math.sqrt(chi) if scale_dy and chi > 0 else 1.0)
    lb = np.asarray(lower if lower is not None else [-np.inf] * m, dtype=float)
    ub = np.asarray(upper if upper is not None else [np.inf] * m, dtype=float)

    calls = 0

    def log_posterior(q: NDArray[np.float64]) -> float:
        nonlocal calls
        calls += 1
        if calls % 250 == 0:
            if abort_check is not None and abort_check():
                raise PosteriorCancelled("posterior sampling cancelled")
            if progress_callback is not None:
                progress_callback(min(calls / num_steps, 1.0))
        p = params.copy()
        p[free] = q
        if np.any(p < lb) or np.any(p > ub):
            return -np.inf
        r = (yv - model_fcn(xv, p)) / sigma
        value = float(-0.5 * np.sum(r**2))
        return value if math.isfinite(value) else -np.inf

    start = params[free]
    covar = base["covar"]  # None when the data do not determine every parameter
    factor = _proposal_factor(
        None if covar is None else np.asarray(covar, dtype=float)[np.ix_(free, free)],
        log_posterior, start)
    scale = step_scale if step_scale is not None else 2.38 / math.sqrt(len(free))
    for _ in range(_PILOT_ROUNDS):
        pilot = mcmc_sample(
            log_posterior, start, num_steps=_PILOT_STEPS, burn_in=0,
            step_size=factor * scale, seed=seed)["accept_rate"]
        if pilot < _ADAPT_BAND[0]:
            scale *= 0.25 if pilot < 0.02 else 0.6
        elif pilot > _ADAPT_BAND[1]:
            scale *= 1.7
        else:
            break
    calls = 0  # progress counts the returned chain only
    out = mcmc_sample(
        log_posterior, start,
        num_steps=num_steps, burn_in=burn_in, step_size=factor * scale, seed=seed,
    )
    drawn = np.asarray(out["samples"], dtype=float).reshape(-1, len(free))
    samples = np.tile(params, (drawn.shape[0], 1))
    samples[:, free] = drawn
    ess = np.full(m, np.nan)
    r_hat = np.full(m, np.nan)
    ess[free] = _effective_sample_size(drawn)
    r_hat[free] = _split_r_hat(drawn)
    with np.errstate(divide="ignore", invalid="ignore"):
        corr = np.atleast_2d(np.corrcoef(drawn, rowvar=False))

    warnings = list(base["warnings"])
    rate = float(out["accept_rate"])
    if not _SANE_BAND[0] <= rate <= _SANE_BAND[1]:
        warnings.append(
            f"the posterior chain did not mix (acceptance rate {rate:.3f}): the medians "
            "and intervals are not reliable")
    if np.any(r_hat[free] > 1.1):
        warnings.append("the two halves of the chain disagree (R-hat > 1.1): sample more steps")
    if np.any(ess[free] < 100):
        warnings.append("fewer than 100 effectively independent samples: sample more steps")
    q = np.percentile(samples, [2.5, 16.0, 50.0, 84.0, 97.5], axis=0)
    return {
        **out,
        "samples": samples,
        "diagnostic": {**out["diagnostic"], "ess": ess, "r_hat": r_hat},
        "params": params,
        "noise_sigma": float(np.median(sigma)),
        "posterior_median": np.asarray(q[2], dtype=float),
        "ci68Low": np.asarray(q[1], dtype=float),
        "ci68High": np.asarray(q[3], dtype=float),
        "ci95Low": np.asarray(q[0], dtype=float),
        "ci95High": np.asarray(q[4], dtype=float),
        "free": [not h for h in held],
        "correlation": corr,
        "warnings": warnings,
    }
