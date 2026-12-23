r"""Posterior sampling of a reflectivity fit with NUTS (a gradient sampler beside DREAM).

Pure calc layer. The SAME model, likelihood and prior as ``calc.refl_dream``: ``exp(-chi2/2)`` with
dR taken at its word, uniform inside each free value's [min, max]; the same result shape (intervals,
R-hat, correlation, derived values, bands, warnings, ``convergence``), so a caller reads either.
What differs is the sampler: the No-U-Turn sampler (``calc.refl_nuts``) driven by the exact
gradient of ``calc.refl_grad``, on the bound-normalised vector ``x`` in the unit box: the
trajectory REFLECTS off the limits (``transform="reflect"``, the default; the uniform prior
inside the limits is exact), or on its
logit ``x = 1 / (1 + exp(-z))`` with the Jacobian ``x (1 - x)`` (``"logit"``). Measured at
values that sit at a limit (``docs/refl_posterior.md``): reflection takes 1.4 to 3 times fewer
gradients per effective sample than the logit, and is as good away from the limits.

Chains. ``chains`` (4), run one after another: one at the fit, the others over-dispersed about
it (twice the fit's own covariance), and, when the multistart of ``calc.refl_multistart`` finds
other solutions
about as good, one chain on each of them. The metric starts as the fit's covariance carried to
``z`` and is learnt in warmup (doubling windows, as Stan). A gradient sampler does not hop between
separate solutions (fringe orders, mirrored angles): if chains that began in different places do
not agree, R-hat says so, the result says so, and recommends DREAM or the evidence; one mode is
never
reported as the whole answer. The chains do not run in threads: at a reflectivity curve's few
hundred points NumPy holds the GIL for nearly all of a gradient, and four threads took 1.3 to 1.5
times the wall time of one (2.5 times the processor time) for the same draws. A time limit is
shared out equally, so every chain gets draws.

Diagnostics reported, and what ``convergence.converged`` needs: split rank-normalised R-hat below
1.01, bulk and tail effective sample size above 400 for EVERY value, no divergent transitions
(at most 0.1 % of the draws, and then a warning), E-BFMI above 0.3, the run not cut short.
A model whose gradient is not exact (a differenced column: ``calc.refl_grad``) is not sampled by
this method: the DREAM result is returned instead, with the reason in ``fallback``.
"""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.refl_dream import _Setup, sample_reflectivity
from quantized.calc.refl_dream_check import check_reproduces, finite
from quantized.calc.refl_evidence import _cov_from_hessian
from quantized.calc.refl_grad import GradientObjective
from quantized.calc.refl_mcmc_diag import ESS_OK, R_HAT_OK, ess_bulk, ess_tail, split_rhat
from quantized.calc.refl_multistart import multistart_reflectivity
from quantized.calc.refl_nuts import NutsResult, nuts_chain
from quantized.calc.refl_posterior_report import band_report, model_notes, parameter_report

__all__ = ["DEFAULT_CHAINS", "sample_reflectivity_nuts"]

F64 = NDArray[np.float64]
DEFAULT_CHAINS = 4
Z_CLIP = 30.0
#: A chain's step cap and the share of divergent draws beyond which the run is not converged.
MAX_DIVERGENT_SHARE = 1e-3
BFMI_OK = 0.3
#: Beyond this reduced chi-squared of the fit the posterior is that of a misfit; NUTS is not tried.
MAX_REDUCED_CHI2 = 10.0


def _softplus(z: F64) -> F64:
    return np.asarray(np.logaddexp(0.0, z), dtype=float)


class _Target:
    """``log p(z)`` and its gradient: the likelihood in ``x = sigmoid(z)`` and the Jacobian."""

    def __init__(self, go: GradientObjective, transform: str = "reflect") -> None:
        self.go = go
        self.calls = 0
        self.reflect = transform == "reflect"

    def __call__(self, z: F64) -> tuple[float, F64]:
        self.calls += 1
        if self.reflect:  # the box itself: the sampler folds the trajectory at the limits
            return self._box(z)
        z = np.clip(z, -Z_CLIP, Z_CLIP)
        x = 1.0 / (1.0 + np.exp(-z))
        try:
            v, g = self.go.value_and_gradient(x)
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            return -math.inf, np.zeros_like(z)
        if not (math.isfinite(v) and np.all(np.isfinite(g))):
            return -math.inf, np.zeros_like(z)
        logp = -0.5 * v - float(np.sum(_softplus(-z) + _softplus(z)))
        return float(logp), np.asarray(-0.5 * g * x * (1.0 - x) + (1.0 - 2.0 * x), dtype=float)


    def _box(self, x: F64) -> tuple[float, F64]:
        try:
            v, g = self.go.value_and_gradient(np.clip(x, 0.0, 1.0))
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            return -math.inf, np.zeros_like(x)
        if not (math.isfinite(v) and np.all(np.isfinite(g))):
            return -math.inf, np.zeros_like(x)
        return -0.5 * float(v), np.asarray(-0.5 * g, dtype=float)


def _logit(x: F64) -> F64:
    x = np.clip(x, 1e-6, 1.0 - 1e-6)
    return np.asarray(np.log(x / (1.0 - x)), dtype=float)


def _chain_objective(template: GradientObjective) -> GradientObjective:
    """A private objective for one chain, sharing the model and what is learnt about it."""
    go = GradientObjective.from_parts(template.params, template.chans, template.masks,
                                      template.model.stack, template.weighting)
    go.model._deps = template.model._deps
    go.model.affine = template.model.affine
    return go


def _starts(x0: F64, cov_x: F64, n: int, rng: np.random.Generator, rivals: list[F64],
            reflect: bool) -> list[F64]:
    chol = np.linalg.cholesky(cov_x + 1e-12 * np.eye(x0.size))
    to = (lambda x: np.clip(x, 1e-4, 1 - 1e-4)) if reflect else _logit
    out = [to(x0)]
    for c in range(1, n):
        if c - 1 < len(rivals):
            x = rivals[c - 1] + 0.1 * (chol @ rng.standard_normal(x0.size))
        else:
            x = x0 + 2.0 * (chol @ rng.standard_normal(x0.size))
        out.append(to(np.clip(x, 0.002, 0.998)))
    return out


def _fallback(reason: str, parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
              dream: dict[str, Any]) -> dict[str, Any]:
    out = sample_reflectivity(parameters, channels, **dream)
    out["method"] = "dream"
    out["fallback"] = reason
    out["warnings"] = [f"the gradient sampler was not used: {reason}", *out["warnings"]]
    return out


def sample_reflectivity_nuts(  # noqa: C901
    parameters: list[dict[str, Any]], channels: list[dict[str, Any]], *,
    centre: dict[str, float] | None = None, weighting: str = "dr", chains: int = DEFAULT_CHAINS,
    warmup: int = 500, draws: int = 500, seed: int | None = None, deadline_s: float | None = None,
    transform: str = "reflect",
    band_draws: int = 200, sld_points: int = 400, starts: int = 4,
    target_accept: float = 0.8, max_depth: int = 8,
    progress_callback: Callable[[float], None] | None = None,
    abort_check: Callable[[], bool] | None = None, graded: list[dict[str, Any]] | None = None,
    repeats: list[dict[str, Any]] | None = None, expect_chi2: float | None = None,
    dream: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Sample the posterior with NUTS; ``draws`` per chain after ``warmup``. ``dream`` are the
    keyword arguments of ``sample_reflectivity`` used if the model needs the fallback (without it
    the fallback runs DREAM with its defaults). Raises what ``sample_reflectivity`` raises for a
    request it refuses, ``DreamCancelled`` on an abort, ``ValueError`` when the deadline passes
    before one draw."""
    t_start = time.monotonic()
    fallback_args: dict[str, Any] = {
        "centre": centre, "weighting": weighting, "seed": seed, "band_draws": band_draws,
        "sld_points": sld_points, "progress_callback": progress_callback,
        "abort_check": abort_check, "graded": graded, "repeats": repeats,
        "expect_chi2": expect_chi2, **(dream or {})}
    if deadline_s is not None:
        fallback_args.setdefault("deadline_s", deadline_s)
    s = _Setup(parameters, channels, centre, weighting, 10**6, 0, 1, 1, band_draws, graded, repeats)
    params, chans, masks, stack = s.params, s.chans, s.masks, s.stack
    n_free, x0 = s.n_free, s.x0
    if chains < 2 or draws < 20 or warmup < 0:
        raise ValueError("NUTS needs at least 2 chains and 20 draws per chain")
    go = GradientObjective.from_parts(params, chans, masks, stack, weighting)
    try:
        r0, jac0 = go.residuals_and_jacobian(x0)
    except (ValueError, ArithmeticError, np.linalg.LinAlgError) as exc:
        return _fallback(f"the gradient could not be computed at the fit ({exc})", parameters,
                         channels, fallback_args)
    start_chi2 = check_reproduces(r0, expect_chi2)
    reduced = start_chi2 / max(s.n_points - n_free, 1)
    if reduced > MAX_REDUCED_CHI2:
        return _fallback(
            f"the fit's reduced chi-squared is {reduced:.0f}: dR or the model is wrong by too much "
            "for a gradient sampler, which needs hundreds of gradient steps per draw on a "
            "posterior that sharp and that far from Gaussian (measured on real files, "
            "docs/refl_posterior.md); fix the model or the errors, or read the DREAM result "
            "as the posterior of a misfit", parameters, channels, fallback_args)
    bad = {n: why for n, why in go.model.columns.items() if why - {"roughness of 0"}}
    if bad or not np.all(np.isfinite(jac0)):
        what = "; ".join(f"{n} ({', '.join(sorted(w - {'roughness of 0'}))})"
                         for n, w in sorted(bad.items())) or "a derivative is not finite"
        return _fallback("the gradient is not exact for " + what + ": a gradient sampler needs "
                         "the exact one", parameters, channels, fallback_args)
    cov_x, _ = _cov_from_hessian(jac0.T @ jac0)
    xc = np.clip(x0, 0.01, 0.99)
    d = 1.0 / (xc * (1.0 - xc))
    cov_z = cov_x * np.outer(d, d)
    sd = np.sqrt(np.diag(cov_z))
    cap = np.minimum(1.0, 4.0 / np.maximum(sd, 1e-12))  # no direction wider than 4 in z
    cov_z = cov_z * np.outer(cap, cap) + 1e-8 * np.eye(n_free)
    rng0 = np.random.default_rng(seed)
    chain_seeds = [int(v) for v in rng0.integers(2**31, size=chains)]
    rivals: list[F64] = []
    rival_note = ""
    if starts > 1:
        at_fit = [{**p, "value": float(params.full(x0)[params.index[str(p["name"])]])
                   if str(p["name"]) in params.index else p["value"]} for p in parameters]
        try:
            ms = multistart_reflectivity(at_fit, channels, starts=starts, screen=40,
                                         seed=int(rng0.integers(2**31)), weighting=weighting,
                                         graded=graded, repeats=repeats)
            sols = [q for q in ms["multistart"]["solutions"][1:] if q["delta_chi2"] <= 25.0]
            for q in sols:
                vals = q["parameters"]
                rivals.append(np.array([(vals[params.names[i]] - params.lo[k]) / params.span[k]
                                        for k, i in enumerate(params.free)]))
            if sols:
                rival_note = (f"the data allow {len(sols) + 1} different solutions about equally "
                              "well; one chain started on each")
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            rivals = []
    reflect = transform == "reflect"
    starts_z = _starts(x0, cov_x, chains, rng0, rivals, reflect)
    if reflect:
        cov_z = cov_x + 1e-12 * np.eye(n_free)

    stopped = {"why": "completed"}
    end = None if deadline_s is None else t_start + deadline_s
    done_iters = [0]
    total_iters = chains * (warmup + draws)

    def run(c: int) -> tuple[NutsResult, int]:
        tgt = _Target(_chain_objective(go), transform)
        rng = np.random.default_rng(chain_seeds[c])
        # this chain's share of the time that is left, so that every chain gets draws
        now = time.monotonic()
        chain_end = None if end is None else now + max(end - now, 0.0) / (chains - c)

        def stop() -> bool:
            done_iters[0] += 1
            if progress_callback is not None and done_iters[0] % 20 == 0:
                progress_callback(min(0.94, 0.9 * done_iters[0] / total_iters))
            if stopped["why"] == "cancelled" or (abort_check is not None and abort_check()):
                stopped["why"] = "cancelled"
                return True
            if chain_end is None or time.monotonic() <= chain_end:
                return False
            stopped["why"] = "deadline"
            return True

        try:
            res = nuts_chain(tgt, starts_z[c], n_warmup=warmup, n_draws=draws, rng=rng,
                             cov0=cov_z, target_accept=target_accept, should_stop=stop,
                             max_depth=max_depth,
                             box=reflect)
        except ValueError:  # no finite density at the start of this chain
            res = NutsResult(np.zeros((0, n_free)), np.zeros(0), np.zeros(0), 0.0, cov_z, 0, 0)
        return res, tgt.calls

    go.model.deps(x0)  # found once; the chains share it
    results = [run(c) for c in range(chains)]
    if stopped["why"] == "cancelled":
        raise DreamCancelled("cancelled while sampling")
    runs = [r for r, _ in results]
    n_have = min((r.draws.shape[0] for r in runs), default=0)
    if stopped["why"] == "completed" and any(r.draws.shape[0] == 0 for r in runs):
        raise ValueError("a chain could not start: the model has no finite density where it was "
                         "started; fit again first")
    if n_have < 20:
        raise ValueError(
            f"the time limit ran out before the chains had 20 draws each ({chains} chains, "
            f"{warmup} warmup iterations); lower the points or the free values, or use DREAM")
    z = np.stack([r.draws[:n_have] for r in runs])  # chains, draws, d
    x = np.clip(z, 0.0, 1.0) if reflect else 1.0 / (1.0 + np.exp(-z))
    warnings: list[str] = []
    if rival_note:
        warnings.append(rival_note)
    short = stopped["why"] == "deadline" or n_have < draws
    if short:
        warnings.append(f"sampling stopped at the {deadline_s:g} s time limit after {n_have} of "
                        f"{draws} draws per chain; the intervals are provisional")

    rhat = split_rhat(x)
    eb, et = ess_bulk(x), ess_tail(x)
    labels = [params.names[i] for i in params.free]
    flagged = [labels[k] for k in range(n_free) if not rhat[k] <= R_HAT_OK]
    low = [labels[k] for k in range(n_free) if not (eb[k] >= ESS_OK and et[k] >= ESS_OK)]
    div = sum(r.divergences for r in runs)
    n_total = sum(r.draws[:n_have].shape[0] for r in runs)
    bfmi = [r.bfmi for r in runs]
    bfmi_low = [b for b in bfmi if math.isfinite(b) and b < BFMI_OK]
    max_depth_hits = sum(1 for r in runs for dpt in r.depths if dpt >= max_depth)
    if flagged:
        warnings.append(
            f"R-hat above {R_HAT_OK} (the chains disagree or have not mixed) for: "
            + ", ".join(flagged) + ". "
            + ("The chains started in separate solutions and did not merge: this posterior "
               "has several modes a gradient sampler cannot weigh; use DREAM, or the evidence "
               "(the layer check)." if rivals else
               "Run longer, or use DREAM: a gradient sampler can miss a second mode."))
    if low:
        warnings.append(f"effective sample size under {ESS_OK:g} (bulk or tail) for: "
                        + ", ".join(low) + "; sample longer")
    if div:
        warnings.append(f"{div} divergent transitions ({100 * div / max(n_total, 1):.2f} % of the "
                        "draws): the posterior has a region the integrator cannot follow (a "
                        "narrow neck, a limit); the intervals may be biased there; use DREAM")
    if bfmi_low:
        warnings.append("the energy is badly explored by at least one chain (E-BFMI below "
                        f"{BFMI_OK}): the posterior has heavy tails the sampler reaches slowly")
    if max_depth_hits:
        warnings.append(f"{max_depth_hits} iterations hit the longest trajectory allowed: the "
                        "posterior is very narrow in some direction; the sampler is slow here")

    pool_x = x.reshape(-1, n_free)
    logp_all = np.concatenate([r.logp[:n_have] for r in runs])
    # the log density holds the Jacobian; the likelihood alone is what MAP means here
    z_flat = z.reshape(-1, n_free)
    jac_term = (np.zeros(z_flat.shape[0]) if reflect
                else -np.sum(_softplus(-z_flat) + _softplus(z_flat), axis=1))
    ll = logp_all - jac_term
    best_i = int(np.argmax(ll))
    best_x = pool_x[best_i] if -2.0 * float(ll[best_i]) < start_chi2 else x0
    best_chi2 = min(-2.0 * float(ll[best_i]), start_chi2)
    extra = {k: {"ess_bulk": finite(float(eb[k])), "ess_tail": finite(float(et[k]))}
             for k in range(n_free)}
    out_params, correlation, edge_warn = parameter_report(
        params, pool_x, np.asarray(best_x, dtype=float), rhat, flagged, [], extra)
    warnings.extend(edge_warn)
    r_bands, sld_bands, mag_bands, n_picked = band_report(
        params, chans, masks, stack, pool_x, band_draws, seed, sld_points, progress_callback,
        abort_check)
    warnings.extend(model_notes(params, stack, np.asarray(best_x, dtype=float)))
    n_div_share = div / max(n_total, 1)
    converged = (stopped["why"] == "completed" and not short and not flagged and not low
                 and n_div_share <= MAX_DIVERGENT_SHARE and not bfmi_low)
    return {
        "method": "nuts",
        "parameters": out_params,
        "free": labels,
        "correlation": correlation,
        "map_chi2": finite(best_chi2),
        "start_chi2": finite(start_chi2),
        "n_points": s.n_points,
        "convergence": {
            "converged": converged,
            "rhat_threshold": R_HAT_OK,
            "rhat_max": finite(float(np.nanmax(rhat))) if np.isfinite(rhat).any() else None,
            "flagged": flagged,
            "unmeasured": [],
            "stopped": stopped["why"],
            "burn": warmup,
            "burn_requested": warmup,
            "thin": 1,
            "n_chains": chains,
            "n_generations": warmup + n_have,
            "n_kept_generations": n_have,
            "n_generations_requested": warmup + draws,
            "n_draws": int(pool_x.shape[0]),
            "n_band_draws": n_picked,
            "n_evaluations": int(sum(c for _, c in results)),
            "seed": seed,
            "reproducible": seed is not None,
            "transform": transform,
            "ess_bulk_min": finite(float(np.nanmin(eb))),
            "ess_tail_min": finite(float(np.nanmin(et))),
            "divergences": int(div),
            "bfmi_min": finite(float(np.nanmin(bfmi))) if np.isfinite(bfmi).any() else None,
            "step_sizes": [float(r.step_size) for r in runs],
            "tree_depth_mean": finite(float(np.mean([dpt for r in runs for dpt in r.depths])))
            if n_total else None,
            "max_depth_hits": int(max_depth_hits),
            "solutions_at_start": len(rivals) + 1,
            "seconds": time.monotonic() - t_start,
        },
        "r_bands": r_bands,
        "sld_bands": sld_bands,
        **({"magnetic_bands": mag_bands} if mag_bands else {}),
        "warnings": warnings,
    }
