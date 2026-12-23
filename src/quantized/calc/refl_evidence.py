r"""The evidence of a reflectivity model: Laplace from the exact gradient, then importance
sampling or nested sampling, each with an error bar.

Pure calc layer. The evidence ``Z = integral of L(x) pi(x) dx`` is taken in the fit's own
coordinates ``x = (p - min) / (max - min)`` with the prior ``pi`` uniform on the unit cube, so it
is the evidence under uniform priors between the parameters' limits and DEPENDS on those limits
(:func:`widening_shift`). The likelihood is one of two forms, the same for both models of a
comparison (:func:`likelihood_form`):

* ``"given"``: ``ln L = -chi2 / 2`` (the errors ``dR`` are believed);
* ``"marginal"``: ``ln L = -(n / 2) ln(chi2)``, the likelihood with the error scale integrated out
  under Jeffreys' prior, for a fit whose errors are known up to a common factor, and for a log
  weighting, which has no chi-squared at all, only a sum of squared log residuals.

Estimators, cheapest first:

* :func:`laplace`: ``ln L(xhat) + (d/2) ln 2 pi - (1/2) ln det H`` with ``H`` the Gauss-Newton
  Hessian from the EXACT Jacobian (``calc.refl_grad``), each direction's width capped at the
  box, the factor of the box's walls applied per coordinate. A few evaluations. Exact for a
  linear model with Gaussian errors away from the walls.
* :func:`importance`: a multivariate-t proposal about the fit with the Laplace covariance, a few
  thousand evaluations; the error bar comes from the weights and the effective sample size says
  when it cannot be trusted.
* :func:`nested`: ``calc.refl_nested`` for the models where the proposal fails (``ess`` low,
  several modes).

``tests/test_refl_evidence.py`` checks the three against a linear model whose evidence is known
in closed form, and against one another on reflectivity fits.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.special import gammaln, logsumexp, ndtr

from quantized.calc.refl_fit import residual_function
from quantized.calc.refl_grad import GradientObjective
from quantized.calc.refl_nested import nested_sampling

__all__ = ["EvidenceModel", "Evidence", "build", "importance", "laplace", "likelihood_form",
           "nested", "widening_shift"]

F64 = NDArray[np.float64]
#: Weights of the proposal's tails and the covariance inflation of the importance sampler.
T_DF = 5.0
INFLATE = 1.6


@dataclass
class Evidence:
    log_z: float
    log_z_err: float
    method: str
    n_evaluations: int
    ess: float | None = None  # importance sampling: the effective sample size over n
    notes: list[str] = field(default_factory=list)
    #: Fraction of the posterior within 5 % of a limit of its box (importance / nested).
    near_limits: float | None = None


def likelihood_form(red_chi2: float, n: int, weighting: str) -> str:
    """``"given"`` where dR can be believed, else ``"marginal"``: log weighting always, and a
    reduced chi-squared (of the fullest model) outside 0.8 to 1.25."""
    if weighting != "dr":
        return "marginal"
    return "given" if 0.8 <= red_chi2 <= 1.25 else "marginal"


class EvidenceModel:
    """One model's chi-squared and Jacobian in the fit's coordinates, and its likelihood."""

    def __init__(self, parameters: list[dict[str, Any]], channels: list[dict[str, Any]],
                 weighting: str, graded: Any, repeats: Any, form: str) -> None:
        params, chans, masks, stack, res, n = residual_function(
            parameters, channels, weighting, graded, repeats)
        self.n_points, self.form, self.weighting = n, form, weighting
        self._res = res
        self._go = GradientObjective.from_parts(params, chans, masks, stack, weighting)
        self.names = [params.names[i] for i in params.free]
        self.x0 = params.x0()
        self.dim = len(self.names)
        self.n_evaluations = 0

    def chi2(self, x: F64) -> float:
        self.n_evaluations += 1
        r = self._res(np.asarray(x, dtype=float))
        return float(r @ r)

    def log_like(self, x: F64) -> float:
        c = self.chi2(x)
        if not math.isfinite(c) or c <= 0:
            return -math.inf
        return -0.5 * c if self.form == "given" else -0.5 * self.n_points * math.log(c)

    def hessian(self, x: F64) -> tuple[F64, float]:
        """Gauss-Newton Hessian of ``-ln L`` at ``x`` (exact Jacobian) and the chi-squared."""
        r, j = self._go.residuals_and_jacobian(np.asarray(x, dtype=float))
        c = float(r @ r)
        tau = 1.0 if self.form == "given" else self.n_points / max(c, 1e-300)
        return tau * (j.T @ j), c


def build(parameters: list[dict[str, Any]], channels: list[dict[str, Any]], *, weighting: str,
          graded: Any, repeats: Any, form: str) -> EvidenceModel:
    return EvidenceModel(parameters, channels, weighting, graded, repeats, form)


def _cov_from_hessian(h: F64) -> tuple[F64, F64]:
    """``(covariance, eigenvalues)`` of a Hessian, with each direction's standard deviation
    capped at half the unit box (a flat direction is as wide as the prior, no wider)."""
    w, v = np.linalg.eigh((h + h.T) / 2.0)
    w = np.maximum(w, 4.0)  # sigma <= 0.5
    return (v / w) @ v.T, w


def laplace(model: EvidenceModel, xhat: F64) -> Evidence:
    """The Laplace evidence at the fitted point ``xhat`` (in ``[0, 1]^d``)."""
    d = model.dim
    xhat = np.asarray(xhat, dtype=float)
    ll = model.log_like(xhat)
    if d == 0:
        return Evidence(ll, 0.0, "laplace", 1)
    h, _c = model.hessian(xhat)
    cov, w = _cov_from_hessian(h)
    logdet_term = 0.5 * float(np.sum(np.log(2.0 * math.pi / w)))
    sd = np.sqrt(np.diag(cov))
    lo, hi = (0.0 - xhat) / sd, (1.0 - xhat) / sd
    wall = float(np.sum(np.log(np.clip(ndtr(hi) - ndtr(lo), 1e-12, 1.0))))
    notes = []
    if wall < -0.5:
        notes.append("the posterior reaches a limit of its box: the Laplace value is corrected "
                     "for it per coordinate, only roughly")
    return Evidence(ll + logdet_term + wall, 0.0, "laplace", 1 + 1, None, notes)


def importance(model: EvidenceModel, xhat: F64, *, n: int = 3000, seed: int = 0) -> Evidence:
    """Importance sampling with a multivariate-t proposal about ``xhat``, TRUNCATED to the box:
    ``n`` points inside it are kept, and the proposal's mass inside (a cheap Monte Carlo, no
    likelihood) normalises it, so no likelihood evaluation is spent outside the prior."""
    d = model.dim
    if d == 0:
        return Evidence(model.log_like(np.zeros(0)), 0.0, "importance", 1)
    h, _c = model.hessian(np.asarray(xhat, dtype=float))
    cov, _w = _cov_from_hessian(h)
    cov = cov * INFLATE**2
    chol = np.linalg.cholesky(cov)
    rng = np.random.default_rng(seed)
    kept_x: list[F64] = []
    kept_lq: list[F64] = []
    drawn = 0
    while sum(len(k) for k in kept_x) < n and drawn < 400 * n:
        m = 4 * n
        z = rng.standard_normal((m, d))
        g = rng.chisquare(T_DF, m) / T_DF
        x = np.asarray(xhat, dtype=float) + (z / np.sqrt(g)[:, None]) @ chol.T
        m2 = np.sum(z**2, axis=1) / g
        log_q = (gammaln((T_DF + d) / 2) - gammaln(T_DF / 2) - 0.5 * d * math.log(T_DF * math.pi)
                 - float(np.sum(np.log(np.diag(chol)))) - 0.5 * (T_DF + d) * np.log1p(m2 / T_DF))
        inside = np.all((x > 0.0) & (x < 1.0), axis=1)
        kept_x.append(x[inside])
        kept_lq.append(log_q[inside])
        drawn += m
    xs, lq = np.vstack(kept_x), np.concatenate(kept_lq)
    p_in = max(len(xs) / drawn, 1e-12)
    xs, lq = xs[:n], lq[:n]
    if len(xs) == 0:
        return Evidence(-math.inf, math.inf, "importance", 0, 0.0,
                        ["the proposal never fell inside the limits"])
    log_w = np.array([model.log_like(x) for x in xs]) - (lq - math.log(p_in))
    top = float(np.max(log_w)) if np.any(np.isfinite(log_w)) else -math.inf
    if not math.isfinite(top):
        return Evidence(-math.inf, math.inf, "importance", len(xs), 0.0,
                        ["no sample of the proposal had a finite likelihood"])
    log_z = float(logsumexp(log_w) - math.log(len(xs)))
    w = np.exp(log_w - top)
    ess = float(w.sum() ** 2 / np.sum(w**2)) / len(xs)
    rel = math.sqrt(max(np.var(w) / len(xs), 0.0)) / max(float(w.mean()), 1e-300)
    near = float(np.sum(w * (np.any((xs < 0.05) | (xs > 0.95), axis=1))) / w.sum())
    notes = [] if ess >= 0.1 else ["the proposal covers the posterior poorly (effective sample "
                                   "size under 10 %)"]
    return Evidence(log_z, rel, "importance", len(xs), ess, notes, near)


def nested(model: EvidenceModel, *, n_live: int = 150, seed: int = 0, repeats: int = 2,
           max_evaluations: int = 250_000, should_stop: Any = None) -> Evidence:
    """Nested sampling over the whole box (the only estimator that finds several modes)."""
    d = model.dim
    if d == 0:
        return Evidence(model.log_like(np.zeros(0)), 0.0, "nested", 1)
    r = nested_sampling(model.log_like, d, n_live=n_live, seed=seed, repeats=repeats,
                        max_evaluations=max_evaluations, should_stop=should_stop)
    near = float(np.sum(r.weights * np.any((r.samples < 0.05) | (r.samples > 0.95), axis=1))
                 / max(r.weights.sum(), 1e-300))
    notes = [] if r.converged else ["the sampler stopped before it converged (budget): the "
                                    "evidence is a lower bound"]
    return Evidence(r.log_z, r.log_z_err, "nested", r.n_evaluations, None, notes, near)


def widening_shift(n_widened: int, factor: float = 2.0) -> float:
    """How much ``ln Z`` of the full model falls when the limits of ``n_widened`` of its free
    values are made ``factor`` times wider: ``-n ln factor`` when the posterior is well inside the
    old limits (what the sampler's ``near_limits`` says), a lower bound otherwise."""
    return -n_widened * math.log(factor)
