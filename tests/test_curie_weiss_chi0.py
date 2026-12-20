"""Curie-Weiss with a temperature-independent term, its errors and the bent-1/chi note."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetic_curie_weiss_data import curie_weiss_data_fit

T = np.arange(100, 300.1, 5.0)


def fit(chi0: float, *, include: bool, noise: float = 0.0, seed: int = 0, rng=(100.0, 300.0)):
    chi = 1.0 / (T + 20.0) + chi0
    if noise:
        chi = chi * (1 + noise * np.random.default_rng(seed).standard_normal(T.size))
    return curie_weiss_data_fit(
        T.tolist(), chi.tolist(), response_basis="molar_susceptibility", fit_range=rng,
        include_chi0=include,
    )


def test_default_is_the_plain_fit_and_unchanged() -> None:
    r = fit(0.0, include=False)
    assert r["C"] == pytest.approx(1.0, rel=1e-9)
    assert r["theta_cw"] == pytest.approx(-20.0, abs=1e-6)
    assert r["chi0_used"] is False and r["chi0"] is None
    assert r["curvature_note"] == ""


@pytest.mark.parametrize("seed", range(5))
def test_chi0_term_recovers_c_theta_and_chi0(seed: int) -> None:
    r = fit(1e-3, include=True, noise=0.003, seed=seed)
    assert r["chi0_used"] is True
    assert r["C"] == pytest.approx(1.0, rel=0.05)
    assert r["theta_cw"] == pytest.approx(-20.0, abs=6.0)
    assert r["chi0"] == pytest.approx(1e-3, rel=0.1)
    assert abs(r["theta_cw"] + 20.0) < 4 * r["theta_err"]


def test_plain_fit_on_a_chi0_sample_says_the_line_is_bent() -> None:
    r = fit(1e-3, include=False, noise=0.003)
    assert r["theta_cw"] < -50.0  # the plain fit is off by the chi0 term: -64 K for -20 K
    assert "curved" in r["curvature_note"] and "chi0" in r["curvature_note"]


@pytest.mark.parametrize("seed", range(10))
def test_straight_line_gets_no_bent_note(seed: int) -> None:
    assert fit(0.0, include=False, noise=0.002, seed=seed)["curvature_note"] == ""


def test_covariance_errors_match_the_scatter() -> None:
    thetas, errs = [], []
    for seed in range(100):
        r = fit(0.0, include=False, noise=0.003, seed=seed)
        thetas.append(r["theta_cw"])
        errs.append(r["theta_err"])
    assert np.std(thetas) == pytest.approx(np.median(errs), rel=0.3)
