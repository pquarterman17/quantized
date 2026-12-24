"""BUG-040: the posterior proposal is scaled per parameter, and a chain that does
not mix says so."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray

import quantized.calc.fit_bootstrap as boot
from quantized.calc.fit_bootstrap import fit_posterior
from quantized.calc.fitting import curve_fit


def _line(x: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
    return p[0] * x + p[1]


_X = np.linspace(0.0, 10.0, 100)
_Y = 5000.0 + 0.01 * _X + np.random.default_rng(1).normal(0.0, 0.05, _X.size)


@pytest.mark.parametrize("x", [_X, _X + 300.0], ids=["near-origin", "strongly-correlated"])
def test_very_different_parameter_scales_still_sample(x: NDArray[np.float64]) -> None:
    y = 5000.0 + 0.01 * x + np.random.default_rng(1).normal(0.0, 0.05, x.size)
    out = fit_posterior(x, y, _line, [0.0, 5000.0])
    se = np.asarray(curve_fit(x, y, _line, [0.0, 5000.0])["errors"])
    half = (out["ci68High"] - out["ci68Low"]) / 2.0
    assert 0.15 < out["accept_rate"] < 0.6
    assert np.all(half > se / 2.0) and np.all(half < se * 2.0)
    assert out["warnings"] == []


def test_same_seed_same_chain() -> None:
    a = fit_posterior(_X, _Y, _line, [0.0, 5000.0], num_steps=2000, burn_in=200, seed=4)
    b = fit_posterior(_X, _Y, _line, [0.0, 5000.0], num_steps=2000, burn_in=200, seed=4)
    np.testing.assert_array_equal(a["samples"], b["samples"])


def test_a_singular_covariance_falls_back_to_probed_scales() -> None:
    def redundant(x: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
        return (p[0] + p[1]) * x  # only the sum is determined

    y = 3.0 * _X + np.random.default_rng(2).normal(0.0, 0.1, _X.size)
    out = fit_posterior(_X, y, redundant, [1.0, 1.0], num_steps=3000, burn_in=500)
    assert 0.1 < out["accept_rate"] < 0.7
    assert np.all(out["ci68High"] > out["ci68Low"])


def test_a_frozen_chain_is_never_returned_silently(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(boot, "_PILOT_ROUNDS", 0)  # no adaptation to rescue it
    out = fit_posterior(
        _X, _Y, _line, [0.0, 5000.0], num_steps=500, burn_in=50, step_scale=1e9
    )
    assert out["accept_rate"] == 0.0
    assert any("did not mix" in w for w in out["warnings"])
