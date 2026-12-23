r"""A small nested sampler for the evidence of a model with a uniform prior on a box.

Pure calc layer (numpy only). Skilling's nested sampling (``AIP Conf. Proc. 735, 395 (2004)``;
Bayesian Analysis 1, 833 (2006)): ``n_live`` points drawn from the prior, the lowest-likelihood one
replaced by a point of the prior with a higher likelihood, the prior volume shrinking by
``exp(-1/n_live)`` per step, the evidence the sum of ``L_i`` times the volume lost.

New points come from SLICE SAMPLING inside the likelihood contour (Neal 2003; as PolyChord,
Handley et al., MNRAS 450, L61 (2015)): from a random live point, along each of the directions of
the Cholesky factor of the live points' covariance (so correlated parameters, a thickness against
an SLD, are walked along their own axes), stepping out from a unit width and shrinking, the
box ``[0, 1]^d`` being the prior's support. No cluster finding: a posterior in several well
separated modes needs ``n_live`` large enough to hold a few points in each (the caller starts the
sampler from the modes it knows and reports the others, ``calc.refl_evidence``).

The error bar of ``ln Z`` is ``sqrt(H / n_live)`` with ``H`` the information (the usual
estimate; it covers the volume-shrinkage noise, not a failed contour walk). The result is checked
against analytic evidences in ``tests/test_refl_nested.py`` (Gaussians in 1 to 8 dimensions,
correlated, and truncated by the box).
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np
from numpy.typing import NDArray

__all__ = ["NestedResult", "nested_sampling"]

F64 = NDArray[np.float64]


@dataclass
class NestedResult:
    log_z: float
    log_z_err: float
    information: float
    n_evaluations: int
    n_iterations: int
    converged: bool  # the remaining live volume could no longer move ln Z by ``dlogz``
    #: Posterior samples with their weights (for the fraction near the box limits, the mean).
    samples: F64
    weights: F64


def _logaddexp(a: float, b: float) -> float:
    return float(np.logaddexp(a, b))


def nested_sampling(
    loglike: Callable[[F64], float], ndim: int, *, n_live: int = 150, seed: int = 0,
    dlogz: float = 0.1, max_evaluations: int = 400_000, repeats: int = 1,
    should_stop: Callable[[], bool] | None = None,
) -> NestedResult:
    """Evidence of ``exp(loglike)`` under a uniform prior on ``[0, 1]^ndim``. Stops when what
    is left of the prior volume cannot change ``ln Z`` by ``dlogz``, or at ``max_evaluations``
    (``converged`` False) or when ``should_stop()`` says so."""
    rng = np.random.default_rng(seed)
    live = rng.uniform(size=(n_live, ndim))
    ll = np.array([loglike(u) for u in live])
    n_eval = n_live
    log_z = -math.inf
    info = 0.0
    log_x = 0.0  # ln of the volume left
    dead_u: list[F64] = []
    dead_w: list[float] = []
    it = 0
    converged = False
    shrink = 1.0 / n_live
    while True:
        worst = int(np.argmin(ll))
        l_star = float(ll[worst])
        log_w = log_x + math.log1p(-math.exp(-shrink))  # the volume lost
        log_zi = l_star + log_w
        z_new = _logaddexp(log_z, log_zi)
        if math.isfinite(z_new):
            info = (math.exp(log_zi - z_new) * l_star
                    + (math.exp(log_z - z_new) * (info + log_z) if math.isfinite(log_z) else 0.0)
                    - z_new)
        log_z = z_new
        dead_u.append(live[worst].copy())
        dead_w.append(log_zi)
        log_x -= shrink
        it += 1
        remaining = float(np.max(ll)) + log_x
        if remaining < log_z + math.log(math.expm1(dlogz)) and it > n_live:
            converged = True
            break
        if n_eval >= max_evaluations or (should_stop is not None and should_stop()):
            break
        # replace the worst by a point of the prior with L > l_star
        seed_i = int(rng.integers(n_live - 1))
        seed_i += seed_i >= worst
        cov = np.cov(live.T) if ndim > 1 else np.array([[float(np.var(live))]])
        cov = np.atleast_2d(cov) + 1e-12 * np.eye(ndim)
        try:
            chol = np.linalg.cholesky(cov)
        except np.linalg.LinAlgError:
            chol = np.diag(np.sqrt(np.maximum(np.diag(cov), 1e-12)))
        pos, l_pos = live[seed_i].copy(), float(ll[seed_i])
        for _ in range(repeats):
            for j in rng.permutation(ndim):
                direction = np.asarray(chol[:, j], dtype=float)
                pos, l_pos, used = _slice(loglike, pos, l_pos, direction, l_star, rng)
                n_eval += used
        live[worst], ll[worst] = pos, l_pos
    # what is left in the live set: equal shares of the last volume
    live_order = np.argsort(ll)
    share = log_x - math.log(n_live)
    for k in live_order:
        log_zi = float(ll[k]) + share
        z_new = _logaddexp(log_z, log_zi)
        info = (math.exp(log_zi - z_new) * float(ll[k])
                + math.exp(log_z - z_new) * (info + log_z) - z_new)
        log_z = z_new
        dead_u.append(live[k].copy())
        dead_w.append(log_zi)
    w = np.exp(np.array(dead_w) - log_z)
    return NestedResult(float(log_z), float(math.sqrt(max(info, 0.0) / n_live)), float(info),
                        n_eval, it, converged, np.array(dead_u), w)


def _slice(loglike: Callable[[F64], float], x0: F64, l0: float, direction: F64, l_star: float,
           rng: np.random.Generator) -> tuple[F64, float, int]:
    """One slice-sampling move from ``x0`` along ``direction`` inside ``L > l_star`` and the
    box; returns the new point, its log-likelihood and the evaluations spent."""
    used = 0

    def inside(t: float) -> bool:
        p = x0 + t * direction
        return bool(np.all((p > 0.0) & (p < 1.0)))

    def good(t: float) -> tuple[bool, float]:
        nonlocal used
        if not inside(t):
            return False, -math.inf
        used += 1
        v = float(loglike(x0 + t * direction))
        return v > l_star, v

    u = rng.uniform()
    lo, hi = -u, 1.0 - u  # a unit width placed at random about 0
    for _ in range(6):  # step out
        if inside(lo) and good(lo)[0]:
            lo -= 1.0
        else:
            break
    for _ in range(6):
        if inside(hi) and good(hi)[0]:
            hi += 1.0
        else:
            break
    for _ in range(80):
        t = rng.uniform(lo, hi)
        ok, v = good(t)
        if ok:
            return x0 + t * direction, v, used
        if t < 0:
            lo = t
        else:
            hi = t
    return x0, l0, used
