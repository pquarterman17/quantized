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
    step_scale: float = 0.02,
    seed: int = 0,
    lower: Sequence[float] | None = None,
    upper: Sequence[float] | None = None,
    fixed: Sequence[bool] | None = None,
    dy: ArrayLike | None = None,
    scale_dy: bool = False,
    proposal: str = "uniform",
    progress_callback: Callable[[float], None] | None = None,
    abort_check: Callable[[], bool] | None = None,
) -> dict[str, Any]:
    """MCMC posterior for a curve fit's parameters (Gaussian likelihood).

    Fits first (the chain starts at the optimum), takes the fit RMSE as the
    fixed noise scale -- or ``dy``, the per-point 1-sigma, multiplied by
    ``sqrt(reduced chi^2)`` when ``scale_dy`` -- applies flat priors inside
    [lower, upper], and samples the parameters that are not ``fixed`` with
    :func:`calc.mcmc.mcmc_sample` (random-walk Metropolis).

    ``proposal="uniform"`` (default) steps every parameter by ``step_scale`` x
    |param| (averaged, floor 1e-6). That one step cannot suit parameters of
    very different size; ``"covariance"`` instead steps along the fit's own
    covariance (``2.4/sqrt(k)`` standard errors, correlations included), which
    mixes well for any scaling.

    Returns the mcmc_sample result (``samples`` in full parameter order) plus
    the base fit params, per-parameter posterior medians / 68% / 95%
    intervals, the free parameters' ``correlation``, ``free`` flags and
    ``warnings`` about the chain.
    """
    if proposal not in ("uniform", "covariance"):
        raise ValueError(f'proposal must be "uniform" or "covariance", got "{proposal}"')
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
        weights=None if sig_in is None else 1.0 / sig_in**2)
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

    warnings: list[str] = []
    basis: NDArray[np.float64] | None = None
    if proposal == "covariance":
        basis = _proposal_basis(base, free)
        if basis is None:
            warnings.append(
                "the fit has no usable covariance, so a single step size was used; "
                "check the acceptance rate")

    def full(q: NDArray[np.float64]) -> NDArray[np.float64]:
        p = params.copy()
        p[free] = params[free] + basis @ q if basis is not None else q
        return p

    calls = 0

    def log_posterior(q: NDArray[np.float64]) -> float:
        nonlocal calls
        calls += 1
        if calls % 250 == 0:
            if abort_check is not None and abort_check():
                raise PosteriorCancelled("posterior sampling cancelled")
            if progress_callback is not None:
                progress_callback(min(calls / num_steps, 1.0))
        p = full(np.asarray(q, dtype=float).ravel())
        if np.any(p < lb) or np.any(p > ub):
            return -np.inf
        r = (yv - model_fcn(xv, p)) / sigma
        value = float(-0.5 * np.sum(r**2))
        return value if math.isfinite(value) else -np.inf

    if basis is None:
        start = params[free]
        step = float(np.mean(np.maximum(step_scale * np.abs(params[free]), 1e-6)))
    else:
        start = np.zeros(len(free))
        step = 2.4 / math.sqrt(len(free))
    out = mcmc_sample(
        log_posterior, start.tolist(),
        num_steps=num_steps, burn_in=burn_in, step_size=step, seed=seed,
    )
    chain = np.asarray(out["samples"], dtype=float).reshape(-1, len(free))
    drawn = params[free] + chain @ basis.T if basis is not None else chain
    samples = np.tile(params, (drawn.shape[0], 1))
    samples[:, free] = drawn
    ess = np.full(m, np.nan)
    r_hat = np.full(m, np.nan)
    ess[free] = _effective_sample_size(drawn)
    r_hat[free] = _split_r_hat(drawn)
    with np.errstate(divide="ignore", invalid="ignore"):
        corr = np.atleast_2d(np.corrcoef(drawn, rowvar=False))

    rate = float(out["accept_rate"])
    if not 0.15 <= rate <= 0.5:
        warnings.append(
            f"acceptance rate {rate:.2f} is outside 0.15 to 0.5: the chain explores poorly, "
            "so the intervals may be unreliable")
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


def _proposal_basis(base: dict[str, Any], free: list[int]) -> NDArray[np.float64] | None:
    """A square root ``L`` of the free parameters' covariance (``L Lᵀ = C``),
    the standard errors alone if ``C`` is not positive definite, else ``None``."""
    cov = np.asarray(base["covar"], dtype=float)[np.ix_(free, free)]
    if np.all(np.isfinite(cov)) and np.all(np.diag(cov) > 0):
        try:
            return np.asarray(np.linalg.cholesky(cov), dtype=float)
        except np.linalg.LinAlgError:
            return np.asarray(np.diag(np.sqrt(np.diag(cov))), dtype=float)
    return None
