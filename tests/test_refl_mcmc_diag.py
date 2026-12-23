"""R-hat and effective sample size on chains whose answer is known."""

from __future__ import annotations

import numpy as np

from quantized.calc.refl_mcmc_diag import ess_bulk, ess_tail, split_rhat


def _ar1(rng: np.random.Generator, m: int, n: int, rho: float) -> np.ndarray:
    x = np.empty((m, n))
    x[:, 0] = rng.standard_normal(m)
    s = np.sqrt(1 - rho**2)
    for t in range(1, n):
        x[:, t] = rho * x[:, t - 1] + s * rng.standard_normal(m)
    return x


def test_independent_draws_have_ess_near_the_count_and_rhat_near_one() -> None:
    x = np.random.default_rng(0).standard_normal((4, 2000, 1))
    assert abs(split_rhat(x)[0] - 1.0) < 0.01
    assert 0.8 * 8000 < ess_bulk(x)[0] < 1.3 * 8000
    assert ess_tail(x)[0] > 0.5 * 8000


def test_an_autocorrelated_chain_has_the_theoretical_ess() -> None:
    rho = 0.9  # tau = (1 + rho) / (1 - rho) = 19
    x = _ar1(np.random.default_rng(1), 4, 5000, rho)
    got = ess_bulk(x)[0]
    assert abs(got - 4 * 5000 / 19.0) < 0.25 * 4 * 5000 / 19.0


def test_chains_in_different_places_are_flagged() -> None:
    rng = np.random.default_rng(2)
    x = rng.standard_normal((4, 1000, 1))
    x[0] += 3.0
    assert split_rhat(x)[0] > 1.1
    y = np.concatenate([rng.standard_normal((2, 1000, 1)) - 4,
                        rng.standard_normal((2, 1000, 1)) + 4])
    assert split_rhat(y)[0] > 1.5 and ess_bulk(y)[0] < 50
