"""The No-U-Turn sampler on densities whose moments are known."""

from __future__ import annotations

import numpy as np

from quantized.calc.refl_mcmc_diag import ess_bulk, split_rhat
from quantized.calc.refl_nuts import nuts_chain


def _chains(f, d: int, n: int = 4, warm: int = 400, draws: int = 600, seed: int = 0,
            cov0: np.ndarray | None = None, dense: bool = True, spread: float = 1.0,
            accept: float = 0.8):
    out = []
    for c in range(n):
        rng = np.random.default_rng(seed + c)
        z0 = spread * rng.standard_normal(d)
        out.append(nuts_chain(f, z0, n_warmup=warm, n_draws=draws, rng=rng, cov0=cov0,
                              dense=dense, target_accept=accept))
    return out


def test_a_strongly_correlated_gaussian() -> None:
    d = 10
    rng = np.random.default_rng(5)
    a = rng.normal(size=(d, d))
    cov = a @ a.T / d + 0.05 * np.eye(d)
    prec = np.linalg.inv(cov)

    def f(z: np.ndarray) -> tuple[float, np.ndarray]:
        return float(-0.5 * z @ prec @ z), -prec @ z

    res = _chains(f, d, spread=2.0)  # the metric starts as the identity and is learnt
    x = np.stack([r.draws for r in res])
    assert np.nanmax(split_rhat(x)) < 1.02 and np.nanmin(ess_bulk(x)) > 400
    assert sum(r.divergences for r in res) == 0
    pooled = x.reshape(-1, d)
    assert np.abs(pooled.mean(axis=0)).max() < 0.2 * np.sqrt(np.diag(cov)).max()
    np.testing.assert_allclose(np.cov(pooled.T), cov, atol=0.25 * np.abs(cov).max())
    # the covariance the sampler settled on is the target's, learnt
    assert np.abs(res[0].covariance / cov - 1.0)[np.diag_indices(d)].max() < 0.6


def _banana(s: float):
    def f(z: np.ndarray) -> tuple[float, np.ndarray]:
        x, y = z
        r = y - x * x
        return float(-0.5 * x * x - 0.5 * (r / s) ** 2), np.array(
            [-x + 2 * x * r / s**2, -r / s**2])
    return f


def test_a_banana_and_a_sharper_one_that_is_flagged() -> None:
    """x ~ N(0, 1), y | x ~ N(x^2, s^2): E[x] = 0, Var[x] = 1, E[y] = 1, Var[y] = 2 + s^2."""
    res = _chains(_banana(1.0), 2, n=6, warm=500, draws=2500, accept=0.95)
    x = np.stack([r.draws for r in res])
    pooled = x.reshape(-1, 2)
    assert abs(pooled[:, 0].mean()) < 0.12 and abs(pooled[:, 0].var() - 1.0) < 0.15
    assert abs(pooled[:, 1].mean() - 1.0) < 0.2 and abs(pooled[:, 1].var() - 3.0) < 0.5
    assert np.nanmax(split_rhat(x)) < 1.02
    # s = 0.3 is too sharp for one step size: the divergences say so, and the chains disagree
    sharp = _chains(_banana(0.3), 2, warm=500, draws=1500)
    assert sum(r.divergences for r in sharp) > 5


def test_a_funnel_is_reported_not_hidden() -> None:
    """Neal's funnel with a log-scale of sd 3: no sampler gets it right in this form, and this one
    must SAY so (divergences); a mild one (sd 1) it samples properly."""
    def make(sd: float):
        def f(z: np.ndarray) -> tuple[float, np.ndarray]:
            v, x = z[0], z[1:]
            lp = -0.5 * v * v / sd**2 - 0.5 * np.sum(x * x) * np.exp(-v) - 0.5 * x.size * v
            gx = -x * np.exp(-v)
            gv = -v / sd**2 + 0.5 * np.sum(x * x) * np.exp(-v) - 0.5 * x.size
            return float(lp), np.concatenate([[gv], gx])
        return f

    hard = _chains(make(3.0), 6, warm=300, draws=400)
    assert sum(r.divergences for r in hard) > 0
    mild = _chains(make(1.0), 6, warm=400, draws=1200)
    v = np.concatenate([r.draws[:, 0] for r in mild])
    assert abs(v.var() - 1.0) < 0.2


def test_the_same_seed_gives_the_same_chain_and_diagonal_metrics_work() -> None:
    def f(z: np.ndarray) -> tuple[float, np.ndarray]:
        return float(-0.5 * np.sum(z * z / np.array([1.0, 25.0]))), -z / np.array([1.0, 25.0])

    a = nuts_chain(f, np.zeros(2), n_warmup=150, n_draws=100, rng=np.random.default_rng(3))
    b = nuts_chain(f, np.zeros(2), n_warmup=150, n_draws=100, rng=np.random.default_rng(3))
    np.testing.assert_array_equal(a.draws, b.draws)
    c = nuts_chain(f, np.zeros(2), n_warmup=300, n_draws=800, rng=np.random.default_rng(4),
                   dense=False)
    assert abs(c.draws[:, 1].std() - 5.0) < 1.0 and c.n_gradients > 0
