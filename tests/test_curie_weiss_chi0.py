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


def _bent_note_rate(n: int, noise: float, trials: int, chi0: float = 0.0, seed: int = 0) -> float:
    """Share of simulated 1/chi lines (chi0 added to chi) that get the bent-line note."""
    rng = np.random.default_rng(seed)
    t = np.linspace(100.0, 300.0, n)
    fired = 0
    for _ in range(trials):
        chi = (1.0 / (t + 20.0) + chi0) * (1 + noise * rng.standard_normal(n))
        r = curie_weiss_data_fit(
            t.tolist(), chi.tolist(), response_basis="molar_susceptibility",
            fit_range=(100.0, 300.0),
        )
        fired += r["curvature_note"] != ""
    return fired / trials


@pytest.mark.parametrize(("n", "noise"), [(20, 0.003), (20, 0.03), (50, 0.01)])
def test_bent_note_false_alarm_rate_on_straight_lines_is_at_most_one_percent(
    n: int, noise: float
) -> None:
    # The old fixed 3-sigma rule fired on 1.3-2.6 % of 20-point lines (measured, 1000 lines).
    assert _bent_note_rate(n, noise, 500, seed=n) <= 0.01


@pytest.mark.parametrize("chi0", [3e-4, 1e-3])
def test_bent_note_still_fires_on_real_curvature(chi0: float) -> None:
    # a temperature-independent term of 10 % (3e-4) or more of chi at 300 K bends 1/chi
    assert _bent_note_rate(50, 0.003, 40, chi0=chi0, seed=7) >= 0.95


def test_r2_belongs_to_the_model_that_is_reported() -> None:
    t = np.linspace(100.0, 400.0, 61)
    chi = 1.0 / (t + 20.0) + 1e-3  # exactly C = 1, theta = -20, chi0 = 1e-3
    kwargs = {"response_basis": "molar_susceptibility", "fit_range": (100.0, 400.0)}
    plain = curie_weiss_data_fit(t.tolist(), chi.tolist(), **kwargs)
    fitted = curie_weiss_data_fit(t.tolist(), chi.tolist(), include_chi0=True, **kwargs)
    assert fitted["chi0_used"]
    assert plain["r2"] < 0.999  # the straight line through a bent 1/chi
    assert fitted["r2"] == pytest.approx(1.0, abs=1e-9)
