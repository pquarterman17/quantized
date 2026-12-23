r"""The No-U-Turn sampler (multinomial, dense or diagonal metric, dual averaging), numpy only.

Pure calc layer. Hoffman and Gelman, *The No-U-Turn Sampler*, JMLR 15, 1593 (2014), with the
multinomial trajectory sampling, the generalised U-turn criterion and the extra checks across
merged subtrees of Betancourt, *A Conceptual Introduction to Hamiltonian Monte Carlo*
(arXiv:1701.02434, 2017), as Stan implements them; step size by the dual averaging of the paper
(initial size by its doubling heuristic); the metric from the caller's covariance, then adapted
over doubling windows of the warmup (Stan's schedule) with the usual shrinkage.

``logp_grad(z)`` returns the log density and its gradient at ``z`` (unconstrained, any real
vector); a non-finite value is a divergence. :func:`nuts_chain` runs one chain and returns the
draws with what is needed to judge them: divergences, tree depths, acceptance, the energy
(E-BFMI), the gradient count. Convergence across chains is judged by ``calc.refl_mcmc_diag``;
nothing here claims it.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

__all__ = ["NutsResult", "nuts_chain"]

F64 = NDArray[np.float64]
LogpGrad = Callable[[F64], tuple[float, F64]]
#: An energy error beyond this is a divergence (Stan's value).
MAX_ENERGY_ERROR = 1000.0


@dataclass
class NutsResult:
    draws: F64  # (n_draws, d), unconstrained
    logp: F64  # (n_draws,)
    energy: F64  # (n_draws,) Hamiltonian at the start of each transition
    step_size: float
    covariance: F64  # the metric's inverse (the covariance the sampler settled on)
    divergences: int = 0
    n_gradients: int = 0
    depths: list[int] = field(default_factory=list)
    accept: float = 0.0
    stopped: bool = False  # ``should_stop`` ended the run early
    divergent_at: list[int] = field(default_factory=list)  # draw indices

    @property
    def bfmi(self) -> float:
        """Energy Bayesian fraction of missing information (low = the energy is badly explored)."""
        e = self.energy
        if e.size < 3 or float(np.var(e)) <= 0:
            return float("nan")
        return float(np.mean(np.diff(e) ** 2) / np.var(e))


class _Metric:
    """``cov`` is the inverse metric; momenta are N(0, cov^-1). ``box`` (a unit box, reflecting
    walls) makes the integrator fold a position that leaves it back in and reflect the momentum in
    the metric (its kinetic energy is kept)."""

    def __init__(self, cov: F64, box: bool = False) -> None:
        self.cov = np.asarray(cov, dtype=float)
        self.chol = np.linalg.cholesky(self.cov)  # cov = L L^T
        self.box = box

    def fold(self, q: F64, p: F64) -> tuple[F64, F64]:
        """Reflect ``q`` into [0, 1]^d and the momentum with it: ``p -> p - 2 v_k / cov_kk e_k``
        for each wall k crossed, ``v = cov p`` (the velocity component across the wall flips, the
        kinetic energy is unchanged)."""
        for _ in range(16):
            out = np.flatnonzero((q < 0.0) | (q > 1.0))
            if out.size == 0:
                break
            k = int(out[0])
            q = q.copy()
            q[k] = -q[k] if q[k] < 0.0 else 2.0 - q[k]
            p = p.copy()
            p[k] -= 2.0 * float(self.cov[k] @ p) / float(self.cov[k, k])
        return q, p

    def momentum(self, rng: np.random.Generator) -> F64:
        w = rng.standard_normal(self.cov.shape[0])
        return np.asarray(np.linalg.solve(self.chol.T, w), dtype=float)  # N(0, cov^-1)

    def velocity(self, p: F64) -> F64:
        return np.asarray(self.cov @ p, dtype=float)

    def kinetic(self, p: F64) -> float:
        return 0.5 * float(p @ self.cov @ p)


@dataclass
class _State:
    q: F64
    p: F64
    grad: F64
    logp: float


@dataclass
class _Tree:
    left: _State  # earliest in time
    right: _State  # latest in time
    proposal: _State
    proposal_energy: float
    log_w: float
    rho: F64  # sum of momenta
    turning: bool
    diverging: bool
    accept_sum: float
    n_leapfrog: int


def _leapfrog(s: _State, eps: float, metric: _Metric, f: LogpGrad) -> _State:
    p = s.p + 0.5 * eps * s.grad
    q = s.q + eps * metric.velocity(p)
    if metric.box:
        q, p = metric.fold(q, p)
    logp, grad = f(q)
    if not math.isfinite(logp) or not np.all(np.isfinite(grad)):
        return _State(q, p, np.zeros_like(q), -math.inf)
    return _State(q, p + 0.5 * eps * grad, grad, logp)


def _criterion(p_sharp_a: F64, p_sharp_b: F64, rho: F64) -> bool:
    return bool(float(p_sharp_a @ rho) > 0.0 and float(p_sharp_b @ rho) > 0.0)


def _build(start: _State, direction: int, depth: int, eps: float, h0: float, metric: _Metric,
           f: LogpGrad, rng: np.random.Generator, counter: list[int]) -> _Tree:
    if depth == 0:
        s = _leapfrog(start, direction * eps, metric, f)
        counter[0] += 1
        h = -s.logp + metric.kinetic(s.p) if math.isfinite(s.logp) else math.inf
        diverging = not math.isfinite(h) or (h - h0) > MAX_ENERGY_ERROR
        log_w = -math.inf if not math.isfinite(h) else h0 - h
        acc = 0.0 if not math.isfinite(h) else min(1.0, math.exp(min(h0 - h, 0.0)))
        return _Tree(s, s, s, h, log_w, s.p.copy(), False, diverging, acc, 1)
    first = _build(start, direction, depth - 1, eps, h0, metric, f, rng, counter)
    if first.turning or first.diverging:
        return first
    far = first.right if direction > 0 else first.left
    second = _build(far, direction, depth - 1, eps, h0, metric, f, rng, counter)
    if direction > 0:
        a, b = first, second
    else:
        a, b = second, first  # a is earlier in time
    return _merge(a, b, rng, second_diverging=second.diverging, second_turning=second.turning,
                  metric=metric)


def _merge(a: _Tree, b: _Tree, rng: np.random.Generator, *, second_diverging: bool,
           second_turning: bool, metric: _Metric) -> _Tree:
    """Join ``a`` (earlier in time) and ``b`` (later); the proposal is one of theirs, chosen by
    multinomial weight (the top level of a transition overrides it with the progressive rule)."""
    log_w = float(np.logaddexp(a.log_w, b.log_w))
    pick_b = rng.uniform() < math.exp(b.log_w - log_w)
    prop, e = (b.proposal, b.proposal_energy) if pick_b else (a.proposal, a.proposal_energy)
    rho = a.rho + b.rho
    turning = second_turning
    if not turning and not second_diverging:
        sa_l, sb_r = metric.velocity(a.left.p), metric.velocity(b.right.p)
        ok = _criterion(sa_l, sb_r, rho)
        sb_l, sa_r = metric.velocity(b.left.p), metric.velocity(a.right.p)
        ok = ok and _criterion(sa_l, sb_l, a.rho + b.left.p)
        ok = ok and _criterion(sa_r, sb_r, b.rho + a.right.p)
        turning = not ok
    return _Tree(a.left, b.right, prop, e, log_w, rho, turning, second_diverging,
                 a.accept_sum + b.accept_sum, a.n_leapfrog + b.n_leapfrog)


def _find_step(q: F64, metric: _Metric, f: LogpGrad, rng: np.random.Generator, eps: float
               ) -> float:
    """The doubling / halving heuristic of the paper (Stan's form) for a first step size."""
    logp, grad = f(q)
    p = metric.momentum(rng)
    s0 = _State(q, p, grad, logp)
    h0 = -logp + metric.kinetic(p)

    def delta(e: float) -> float:
        s1 = _leapfrog(s0, e, metric, f)
        return h0 - (-s1.logp + metric.kinetic(s1.p)) if math.isfinite(s1.logp) else -math.inf

    up = delta(eps) > math.log(0.8)
    for _ in range(60):
        d = delta(eps)
        if up and not d > math.log(0.8):
            break
        if not up and d > math.log(0.8):
            break
        eps = eps * 2.0 if up else eps * 0.5
    return float(eps)


def _transition(q: F64, logp: float, grad: F64, eps: float, metric: _Metric, f: LogpGrad,
                rng: np.random.Generator, max_depth: int, counter: list[int]
                ) -> tuple[F64, float, F64, float, int, float, bool, float]:
    """One NUTS transition: ``(q, logp, grad, H0, depth, accept_stat, divergent, n_leapfrog)``."""
    p0 = metric.momentum(rng)
    h0 = -logp + metric.kinetic(p0)
    s0 = _State(q, p0, grad, logp)
    tree = _Tree(s0, s0, s0, h0, 0.0, p0.copy(), False, False, 0.0, 0)
    depth = 0
    divergent = False
    while depth < max_depth:
        go_right = rng.uniform() < 0.5
        start = tree.right if go_right else tree.left
        new = _build(start, 1 if go_right else -1, depth, eps, h0, metric, f, rng, counter)
        depth += 1
        if new.diverging:
            divergent = True
        if new.turning or new.diverging:
            tree = _Tree(tree.left, tree.right, tree.proposal, tree.proposal_energy, tree.log_w,
                         tree.rho, True, new.diverging, tree.accept_sum + new.accept_sum,
                         tree.n_leapfrog + new.n_leapfrog)
            break
        a, b = (tree, new) if go_right else (new, tree)  # a is earlier in time
        merged = _merge(a, b, rng, second_diverging=False, second_turning=False, metric=metric)
        # progressive sampling at the top level: accept the new subtree's proposal with
        # probability w_new / w_old (not w_new / (w_old + w_new))
        p_new = 1.0 if new.log_w >= tree.log_w else math.exp(new.log_w - tree.log_w)
        keep_new = rng.uniform() < p_new
        prop, e = (new.proposal, new.proposal_energy) if keep_new else (
            tree.proposal, tree.proposal_energy)
        tree = _Tree(merged.left, merged.right, prop, e, merged.log_w, merged.rho, merged.turning,
                     False, merged.accept_sum, merged.n_leapfrog)
        if tree.turning:
            break
    s = tree.proposal
    accept = tree.accept_sum / max(tree.n_leapfrog, 1)
    return s.q, s.logp, s.grad, h0, depth, accept, divergent, float(tree.n_leapfrog)


def _regularised(samples: F64, prior: F64) -> F64:
    """The window's covariance shrunk a little (Stan's rule) towards the diagonal of ``prior``, the
    metric it replaces: scale-aware, since a parameter's variance may be 1e-8, not 1."""
    n = samples.shape[0]
    cov = np.cov(samples.T) if samples.shape[1] > 1 else np.array([[float(np.var(samples))]])
    cov = np.atleast_2d(cov)
    return np.asarray((n / (n + 5.0)) * cov + 1e-3 * (5.0 / (n + 5.0)) * np.diag(np.diag(prior)),
                      dtype=float)


def nuts_chain(
    logp_grad: LogpGrad, z0: F64, *, n_warmup: int, n_draws: int, rng: np.random.Generator,
    cov0: F64 | None = None, dense: bool = True, target_accept: float = 0.8, max_depth: int = 10,
    adapt_metric: bool = True, should_stop: Callable[[], bool] | None = None, box: bool = False,
) -> NutsResult:
    """One chain: ``n_warmup`` adaptation iterations (not returned), then ``n_draws``. ``box``:
    the density lives on the unit box and the trajectory reflects off its walls (the alternative
    to a logit transform; ``logp_grad`` is then the density in the box itself).

    ``cov0`` is the starting covariance (an approximation of the posterior's, e.g. the fit's);
    the identity if None. ``dense=False`` keeps only its diagonal, in the start and in every
    update."""
    d = z0.size
    cov = np.eye(d) if cov0 is None else np.asarray(cov0, dtype=float).copy()
    if not dense:
        cov = np.diag(np.diag(cov))
    metric = _Metric(cov, box)
    q = np.asarray(z0, dtype=float).copy()
    logp, grad = logp_grad(q)
    counter = [1]
    if not math.isfinite(logp):
        raise ValueError("the starting point has no finite log density")
    eps = _find_step(q, metric, logp_grad, rng, 1.0)
    # dual averaging
    mu, gamma, t0, kappa = math.log(10.0 * eps), 0.05, 10.0, 0.75
    h_bar, log_eps_bar, m = 0.0, 0.0, 0
    # the warmup schedule: initial fast interval, doubling slow windows, final fast interval
    init = max(int(0.15 * n_warmup), 1) if n_warmup >= 20 else 0
    term = max(int(0.10 * n_warmup), 1) if n_warmup >= 20 else 0
    windows: list[tuple[int, int]] = []
    if adapt_metric and n_warmup >= 100:
        size, start = max(int(0.075 * n_warmup), 10), init
        while start < n_warmup - term:
            end = start + size
            if end + 2 * size > n_warmup - term:
                end = n_warmup - term
            windows.append((start, end))
            start, size = end, size * 2
    buf: list[F64] = []
    out_q = np.empty((n_draws, d))
    out_lp, out_e = np.empty(n_draws), np.empty(n_draws)
    depths: list[int] = []
    accept_sum, n_div, div_at = 0.0, 0, []
    stopped = False
    for it in range(n_warmup + n_draws):
        if should_stop is not None and should_stop():
            stopped = True
            break
        q, logp, grad, h0, depth, acc, div, _n = _transition(
            q, logp, grad, eps, metric, logp_grad, rng, max_depth, counter)
        if it < n_warmup:
            m += 1
            eta = 1.0 / (m + t0)
            h_bar = (1 - eta) * h_bar + eta * (target_accept - acc)
            log_eps = mu - math.sqrt(m) / gamma * h_bar
            xi = m ** (-kappa)
            log_eps_bar = xi * log_eps + (1 - xi) * log_eps_bar
            eps = math.exp(log_eps)
            for (a, b) in windows:
                if a <= it < b:
                    buf.append(q.copy())
                if it == b - 1 and len(buf) > 10:
                    new = _regularised(np.array(buf), metric.cov)
                    metric = _Metric(new if dense else np.diag(np.diag(new)), box)
                    buf = []
                    eps = _find_step(q, metric, logp_grad, rng, eps)
                    mu, h_bar, log_eps_bar, m = math.log(10.0 * eps), 0.0, 0.0, 0
            if it == n_warmup - 1:
                eps = math.exp(log_eps_bar)
        else:
            k = it - n_warmup
            out_q[k], out_lp[k], out_e[k] = q, logp, h0
            depths.append(depth)
            accept_sum += acc
            if div:
                n_div += 1
                div_at.append(k)
    got = n_draws if not stopped else max(it - n_warmup, 0)
    return NutsResult(out_q[:got], out_lp[:got], out_e[:got], float(eps), metric.cov, n_div,
                      counter[0], depths, accept_sum / max(got, 1), stopped, div_at)
