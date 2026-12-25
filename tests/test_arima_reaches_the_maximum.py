"""ARIMA fits outside the trending d = 1 case that also used to stop short.

The reference is the exact Gaussian likelihood from the full covariance matrix
(MA-infinity weights, Cholesky; no Kalman filter) at parameters stated here: a
maximum-likelihood fit can never report less than the likelihood of any
admissible parameter set.
"""

from __future__ import annotations

import numpy as np
from scipy.linalg import cho_factor, cho_solve, toeplitz

from quantized.calc.ts_arima import fit_arima


def _noise(n: int) -> np.ndarray:
    u = np.modf(np.abs(np.sin(np.arange(1, 2 * n + 1) * 12.9898)) * 43758.5453)[0]
    return np.asarray(np.sqrt(-2.0 * np.log(u[:n])) * np.cos(2.0 * np.pi * u[n:]))


def _exact_loglik(
    w: np.ndarray, mean: float, phi: list[float], theta: list[float], sigma2: float
) -> float:
    psi = np.zeros(4000)
    for j in range(psi.size):
        psi[j] = 1.0 if j == 0 else theta[j - 1] if j <= len(theta) else 0.0
        psi[j] += sum(a * psi[j - 1 - i] for i, a in enumerate(phi) if j > i)
    n = w.size
    gamma = np.array([psi[: psi.size - k] @ psi[k:] for k in range(n)])
    chol = cho_factor(sigma2 * toeplitz(gamma), lower=True)
    z = w - mean
    logdet = 2.0 * float(np.sum(np.log(np.diag(chol[0]))))
    return -0.5 * float(n * np.log(2.0 * np.pi) + logdet + z @ cho_solve(chol, z))


def test_twice_differenced_series_without_a_trend() -> None:
    """The fit stopped 2.8 below the maximum, at ar 0.92 / ma -0.95."""
    y = np.cumsum(np.cumsum(_noise(200)))
    res = fit_arima(y, (1, 2, 1), steps=0)
    reference = _exact_loglik(np.diff(y, 2), 0.0, [0.888], [-0.851], 0.951)
    assert res["loglik"] >= reference - 1e-6
    est = [p["estimate"] for p in res["params"]]
    assert abs(res["loglik"] - _exact_loglik(np.diff(y, 2), 0.0, est[:1], est[1:2], est[2])) < 1e-3


def test_undifferenced_fit_of_a_clean_ramp() -> None:
    """A ramp of slope 1 with noise 0.1, d = 0: the innovation variance came out
    as 0.93, the size of the step instead of the noise."""
    y = np.arange(120.0) + 0.1 * _noise(120)
    res = fit_arima(y, (2, 0, 1), steps=0)
    reference = _exact_loglik(y, 59.5, [1.98, -0.9802], [-0.9], 0.03)
    assert reference > -125.0  # the short stop reported -171.4
    assert res["loglik"] >= reference
    assert res["sigma2"] < 0.05
