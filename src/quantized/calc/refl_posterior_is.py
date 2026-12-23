"""The posterior of a reflectivity fit by importance sampling about the fit, checked by Pareto k.

Pure calc layer. The SAME model, likelihood and prior as ``calc.refl_dream`` (``exp(-chi2/2)``,
uniform inside each free value's limits) and the same result shape. Where the posterior is close
to the Gaussian the fit's covariance describes, which is most fits that converged on a model the
data support, this takes a few thousand model evaluations where a Markov chain takes hundreds of
thousands, and it SAYS when it is not (``docs/refl_posterior.md``).

Proposal. Multivariate t (5 degrees of freedom) about the fit with its covariance; a wide one
(three times as wide, 1 draw in 10) against heavy tails; one more on every other solution the
multistart of ``calc.refl_multistart`` finds about as good, each with its own covariance, so
separate solutions are WEIGHED, which a gradient sampler cannot. All of them together are one
mixture and every draw is weighted by it (deterministic mixture weights, each component in the
share of the draws it made). While the sample is
poor, a component with the weighted mean and covariance so far, shrunk toward the fit's by the
effective size while that is under two per value, is added. A draw outside the limits has weight 0.

The weights are Pareto smoothed (``calc.refl_psis``). Tail shape above 0.7, or under 100
effective samples: the importance sample is NOT returned. The gradient sampler is run instead up
to :data:`NUTS_MAX_FREE` free values (beyond that it takes hours) and DREAM above; the result says
which, and why (with a time limit, importance sampling has half of it). A mode the fit and the
multistart both missed is missed here too, as it is by a gradient sampler.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.special import gammaln, logsumexp

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.refl_dream import _Posterior, _Setup, sample_reflectivity
from quantized.calc.refl_dream_check import check_reproduces, finite
from quantized.calc.refl_evidence import _cov_from_hessian
from quantized.calc.refl_grad import GradientObjective
from quantized.calc.refl_multistart import multistart_reflectivity
from quantized.calc.refl_posterior_nuts import sample_reflectivity_nuts
from quantized.calc.refl_posterior_report import band_report, model_notes, parameter_report
from quantized.calc.refl_posterior_verdict import weighted_verdict
from quantized.calc.refl_psis import judged_k, psis, systematic_resample

__all__ = ["NUTS_MAX_FREE", "sample_reflectivity_importance"]

F64 = NDArray[np.float64]
T_DF = 5.0
NUTS_MAX_FREE = 15
#: The effective sample size at which more draws are not worth their time, and the pool the
#: weighted sample is resampled into for the report.
ESS_ENOUGH = 3000.0
POOL = 20_000
MAX_MISSES = 50


class _T:
    """One multivariate-t component: draws and log density (not truncated)."""

    def __init__(self, mean: F64, cov: F64, share: float) -> None:
        self.mean, self.share = mean, share
        #: Draws this component is expected to have made over all rounds: its weight in the
        #: mixture every draw is judged against (one added late made none of the early ones).
        self.drawn = 0.0
        self.chol = np.linalg.cholesky(cov + 1e-12 * np.eye(mean.size))
        d = mean.size
        self.norm = float(gammaln((T_DF + d) / 2) - gammaln(T_DF / 2)
                          - 0.5 * d * math.log(T_DF * math.pi) - np.sum(np.log(np.diag(self.chol))))

    def draw(self, rng: np.random.Generator, m: int) -> F64:
        z = rng.standard_normal((m, self.mean.size))
        g = rng.chisquare(T_DF, m) / T_DF
        return np.asarray(self.mean + (z / np.sqrt(g)[:, None]) @ self.chol.T, dtype=float)

    def log_pdf(self, x: F64) -> F64:
        r = np.linalg.solve(self.chol, (x - self.mean).T)
        m2 = np.sum(r**2, axis=0)
        return np.asarray(self.norm - 0.5 * (T_DF + self.mean.size) * np.log1p(m2 / T_DF))


def _draw(comps: list[_T], rng: np.random.Generator, n: int) -> F64:
    """At least ``n`` draws inside the limits (the components by their shares), unless not one
    draw in :data:`MAX_MISSES` lands there. A draw outside costs no model evaluation; it still
    counts in the mixture, which is what keeps the weights right across rounds."""
    shares = np.array([c.share for c in comps])
    shares = shares / shares.sum()
    got: list[F64] = []
    have = tried = 0
    m = n
    while have < n and tried < MAX_MISSES * n:
        counts = rng.multinomial(m, shares)
        x = np.vstack([c.draw(rng, int(k)) for c, k in zip(comps, counts, strict=True) if k])
        x = x[np.all((x >= 0.0) & (x <= 1.0), axis=1)]
        for c, share in zip(comps, shares, strict=True):
            c.drawn += m * float(share)
        tried += m
        have += len(x)
        got.append(x)
        m = int(min(max(1.2 * (n - have) * tried / max(have, 1), 50), 10 * n))
    return np.asarray(np.vstack(got), dtype=float)


def _mixture(comps: list[_T], x: F64) -> F64:
    used = [c for c in comps if c.drawn > 0]
    drawn = np.array([c.drawn for c in used])
    logs = np.array([c.log_pdf(x) for c in used]) + np.log(drawn / drawn.sum())[:, None]
    return np.asarray(logsumexp(logs, axis=0), dtype=float)


def _adapted(xs: F64, log_w: F64, cov0: F64) -> _T:
    """A component where the weight has been found. While a few draws carry nearly all of it,
    the weights are tempered until enough count: a proposal that started far from the posterior
    then walks to it instead of collapsing on its best draw."""
    n_free = xs.shape[1]
    want = min(3.0 * n_free + 20.0, 0.5 * len(xs))
    top = float(np.max(log_w[np.isfinite(log_w)])) if np.isfinite(log_w).any() else 0.0
    power = 1.0
    while True:
        w = np.where(np.isfinite(log_w), np.exp(power * (log_w - top)), 0.0)
        w = w / max(float(w.sum()), 1e-300)
        ess = float(1.0 / max(np.sum(w**2), 1e-300))
        if ess >= want or power < 0.02:
            break
        power *= 0.7
    mean = w @ xs
    dx = xs - mean
    # shrink toward the fit's covariance only while too few points span the space: where the fit
    # is a misfit its covariance has the wrong shape, and holding on to it stops the walk
    lam = 0.999 if ess >= 2.0 * n_free else ess / (ess + 3.0 * n_free)
    cov = lam * (dx * w[:, None]).T @ dx * 1.2**2 + (1.0 - lam) * cov0 * 1.5**2
    return _T(np.clip(mean, 0.0, 1.0), cov, 0.9)


def sample_reflectivity_importance(  # noqa: C901
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], *,
    centre: dict[str, float] | None = None, weighting: str = "dr", samples: int = 10_000,
    seed: int | None = None, deadline_s: float | None = None, band_draws: int = 200,
    sld_points: int = 400, starts: int = 4,
    progress_callback: Callable[[float], None] | None = None,
    abort_check: Callable[[], bool] | None = None, graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None, expect_chi2: float | None = None,
    fallback: bool = True, dream: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Sample the posterior by importance sampling with at most ``samples`` model evaluations.
    ``dream`` are extra keyword arguments of ``sample_reflectivity`` for the fallback. Raises
    ``DreamCancelled`` on an abort and ``ValueError`` as ``sample_reflectivity`` does."""
    t_start = time.monotonic()
    s = _Setup(parameters, channels, centre, weighting, 10**6, 0, 1, 1, band_draws, graded, repeats)
    params, chans, masks, stack = s.params, s.chans, s.masks, s.stack
    n_free, x0 = s.n_free, s.x0
    if samples < 500:
        raise ValueError("importance sampling needs at least 500 samples")
    target = _Posterior(params, chans, masks, stack)
    start_chi2 = check_reproduces(target.residuals(x0), expect_chi2)
    go = GradientObjective.from_parts(params, chans, masks, stack, weighting)
    # with a fallback to run, half the time limit is kept for it
    end = None if deadline_s is None else t_start + deadline_s * (0.5 if fallback else 1.0)

    def check_abort() -> None:
        if abort_check is not None and abort_check():
            raise DreamCancelled("cancelled while sampling")

    def covariance(x: F64) -> F64:
        _r, jac = go.residuals_and_jacobian(x)
        return _cov_from_hessian(jac.T @ jac)[0]

    rng = np.random.default_rng(seed)
    cov0 = covariance(x0)
    comps = [_T(x0, cov0 * 1.1**2, 0.9), _T(x0, cov0 * 9.0, 0.1)]
    solutions = 1
    adapted: list[_T] = []
    if starts > 1:
        check_abort()
        at_fit = [{**p, "value": float(params.full(x0)[params.index[str(p["name"])]])
                   if str(p["name"]) in params.index else p["value"]} for p in parameters]
        try:
            ms = multistart_reflectivity(at_fit, channels, starts=starts, screen=40,
                                         seed=int(rng.integers(2**31)), weighting=weighting,
                                         graded=graded, repeats=repeats, abort_check=abort_check,
                                         total_deadline_s=None if end is None
                                         else 0.4 * max(end - time.monotonic(), 0.0))
            for q in ms["multistart"]["solutions"][1:]:
                if q["delta_chi2"] > 25.0:
                    continue
                vals = q["parameters"]
                at = np.clip([(vals[params.names[i]] - params.lo[k]) / params.span[k]
                              for k, i in enumerate(params.free)], 0.0, 1.0)
                comps.append(_T(at, covariance(at) * 1.1**2, 0.9))
                solutions += 1
        except FitAborted as exc:
            raise DreamCancelled("cancelled while looking for other solutions") from exc
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            pass  # no other start could be tried: the fit's own solution is sampled

    xs = np.zeros((0, n_free))
    ll = np.zeros(0)
    batch = max(samples // 8, 250)
    used, weights, stopped = 0, np.zeros(0), "completed"
    k = k_raw = math.inf
    while used < samples:
        x = _draw(comps, rng, min(batch, samples - used))
        if not len(x):
            break
        used += len(x)
        new = np.empty(len(x))
        for i, v in enumerate(x):
            if i % 50 == 0:
                check_abort()
                if end is not None and time.monotonic() > end:
                    stopped, x, new = "deadline", x[:i], new[:i]
                    break
            r = target.residuals(v)
            c = float(r @ r)
            new[i] = -0.5 * c if math.isfinite(c) else -math.inf
        xs, ll = np.vstack([xs, x]), np.concatenate([ll, new])
        if not len(xs):
            break
        weights, k_raw = psis(ll - _mixture(comps, xs))
        k = judged_k(weights, k_raw)
        ess = float(1.0 / np.sum(weights**2)) if weights.any() else 0.0
        if progress_callback is not None:
            progress_callback(min(0.9, max(used / samples, ess / ESS_ENOUGH)))
        if stopped == "deadline" or (ess >= ESS_ENOUGH and k <= 0.5):
            break
        if used >= samples // 2 and ess < 10 and not k <= 1.0:
            break  # hopeless: do not spend the rest before the fallback
        if ess < 0.25 * len(xs) or not k <= 0.5:
            new_comp = _adapted(xs, ll - _mixture(comps, xs), cov0)
            # the newest does the drawing: an older adapted one keeps only its place in the
            # weights, and the first one (about the fit) a small share
            for old in adapted:
                old.share = 0.0
            comps[0].share = 0.2
            adapted.append(new_comp)
            comps.append(new_comp)

    seen = (weighted_verdict(xs, weights, [params.names[i] for i in params.free], k)
            if len(xs) else None)
    ess = float(1.0 / np.sum(weights**2)) if weights.any() else 0.0
    if seen is None or seen.state == "unreliable":
        why = (f"importance sampling about the fit does not describe this posterior (Pareto k "
               f"{k:.2f}, {ess:.0f} effective samples of {len(xs)})")
        if not fallback:
            raise ValueError(why + "; use DREAM")
        left = None if deadline_s is None else max(deadline_s - (time.monotonic() - t_start), 1.0)
        common: dict[str, Any] = {
            "centre": centre, "weighting": weighting, "seed": seed, "band_draws": band_draws,
            "sld_points": sld_points, "progress_callback": progress_callback,
            "abort_check": abort_check, "graded": graded, "repeats": repeats,
            "expect_chi2": expect_chi2}
        if left is not None:
            common["deadline_s"] = left
        if n_free <= NUTS_MAX_FREE:
            out = sample_reflectivity_nuts(parameters, channels, dream={**(dream or {})},
                                           draws=max(500, samples // 4 // 5), **common)
        else:
            out = sample_reflectivity(parameters, channels, **{**common, **(dream or {})})
            out["method"] = "dream"
        out["fallback"] = why + ("; " + out["fallback"] if out.get("fallback") else "")
        out["warnings"] = [f"{why}; the {out['method'].upper()} sampler was run instead",
                           *out["warnings"]]
        return out

    warnings: list[str] = []
    if solutions > 1:
        warnings.append(f"the data allow {solutions} different solutions about equally well; all "
                        "were sampled and weighed, and an interval may span more than one")
    if stopped == "deadline":
        warnings.append(f"sampling stopped for the {deadline_s:g} s time limit after {len(xs)} "
                        "draws; the state below judges what was drawn")
    if seen.sentence:
        warnings.append(seen.sentence)
    pool = xs[systematic_resample(weights, POOL, rng)]
    best = int(np.argmax(ll))
    best_x = xs[best] if -2.0 * float(ll[best]) < start_chi2 else x0
    labels = [params.names[i] for i in params.free]
    out_params, correlation, edge_warn = parameter_report(
        params, pool, np.asarray(best_x, dtype=float), np.full(n_free, np.nan), [], [],
        seen.per_value)
    warnings.extend(edge_warn)
    r_bands, sld_bands, mag_bands, n_picked = band_report(
        params, chans, masks, stack, pool, band_draws, seed, sld_points, progress_callback,
        abort_check)
    warnings.extend(model_notes(params, stack, np.asarray(best_x, dtype=float)))
    return {
        "method": "importance",
        "parameters": out_params,
        "free": labels,
        "correlation": correlation,
        "map_chi2": finite(min(-2.0 * float(ll[best]), start_chi2)),
        "start_chi2": finite(start_chi2),
        "n_points": s.n_points,
        "convergence": {
            **seen.fields,
            "converged": True,  # an unreliable sample never gets here
            "rhat_threshold": 1.2,
            "rhat_max": None,
            "flagged": [],
            "unmeasured": [],
            "stopped": stopped,
            "burn": 0,
            "burn_requested": 0,
            "thin": 1,
            "n_chains": 1,
            "n_generations": 1,
            "n_kept_generations": 1,
            "n_generations_requested": 1,
            "n_draws": len(xs),
            "n_band_draws": n_picked,
            "n_evaluations": target.n_evaluations,
            "seed": seed,
            "reproducible": seed is not None,
            "pareto_k": finite(k_raw),
            "ess": finite(ess),
            "solutions_at_start": solutions,
            "seconds": time.monotonic() - t_start,
        },
        "r_bands": r_bands,
        "sld_bands": sld_bands,
        **({"magnetic_bands": mag_bands} if mag_bands else {}),
        "warnings": warnings,
    }
