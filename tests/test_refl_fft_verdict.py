"""Reflectivity FFT: a single film is not a superlattice (Parratt simulations).

Regression: ``doReflFFT``'s harmonic heuristic reported every single film as a
repeated bilayer (a 15 nm film as 3 repeats, 45 nm). The truth below is the
layer stack given to ``parratt_refl``; the FFT peak list is the code under test.
The simulated grids here are the held-out set the thresholds were not tuned on.
"""

from __future__ import annotations

import itertools
import math

import numpy as np
import pytest

from quantized.calc.reductions_fft import reflectivity_fft
from quantized.calc.reflectivity import parratt_refl

SUB = 2.0e-5


def _counts(layers: list[list[float]], i0: float, seed: int) -> tuple[np.ndarray, np.ndarray]:
    q = np.linspace(0.01, 0.30, 600)
    r = parratt_refl(q, layers)
    rng = np.random.default_rng(seed)
    cts = rng.poisson(r * i0 + 1.0)
    return q, np.maximum((cts - 1.0) / i0, 1e-9)


def _film(t_nm: float, sigma: float, beta: float) -> list[list[float]]:
    return [[0, 0, 0, 0], [t_nm * 10, 5.5e-5, beta, sigma], [0, SUB, 0, sigma]]


def _superlattice(period_nm: float, n: int, frac: float, sigma: float) -> list[list[float]]:
    a = period_nm * 10 * frac
    layers = [[0.0, 0.0, 0.0, 0.0]]
    for _ in range(n):
        layers += [[a, 6.0e-5, 1e-6, sigma], [period_nm * 10 - a, 1.0e-5, 1e-6, sigma]]
    layers.append([0.0, SUB, 0.0, sigma])
    return layers


def _run(layers: list[list[float]], i0: float, seed: int, **kw: object) -> dict:
    q, r = _counts(layers, i0, seed)
    return reflectivity_fft(q, r, is_neutron=True, max_thickness_nm=300.0, **kw)  # type: ignore[arg-type]


SINGLES = list(itertools.product((7, 12, 20, 33, 55, 90), (3, 6), (3e5, 3e6)))


@pytest.mark.parametrize(("t_nm", "sigma", "i0"), SINGLES)
def test_a_single_film_is_never_called_a_superlattice(t_nm: int, sigma: int, i0: float) -> None:
    out = _run(_film(t_nm, sigma, 1e-6), i0, seed=1)
    sl = out["superlattice"]
    assert sl["detected"] is False
    assert sl["verdict"] in ("single_film", "undetermined")
    assert math.isnan(sl["total_thickness_nm"])


def test_matlab_mode_still_reports_the_single_film_as_a_superlattice() -> None:
    """The parity path stays reachable (the goldens use it) and keeps the bug."""
    out = _run(_film(15, 3, 1e-6), 3e6, seed=1, superlattice_mode="matlab")
    assert out["superlattice"]["detected"] is True
    assert out["superlattice"]["total_thickness_nm"] > 40.0  # 3 x the film
    assert out["superlattice"]["verdict"] == "matlab"


def test_single_film_thickness_is_the_strongest_peak_with_an_uncertainty() -> None:
    out = _run(_film(33, 3, 1e-6), 3e6, seed=1)
    assert out["superlattice"]["verdict"] == "single_film"
    assert out["thicknesses_nm"][0] == pytest.approx(33.0, rel=0.12)
    assert out["harmonic_labels"][0] == "Film"
    u = out["thickness_uncertainties_nm"][0]
    assert u is not None and 0 < u < 10
    assert "not a statistical error" in out["uncertainty_note"]


SUPERLATTICES = [
    (10, 10, 0.5, 5e6),
    (10, 5, 0.5, 5e6),
    (15, 8, 0.5, 5e6),
    (9, 8, 0.4, 5e6),
    (6, 10, 0.5, 5e6),
]


@pytest.mark.parametrize(("period", "n", "frac", "i0"), SUPERLATTICES)
def test_a_real_superlattice_is_detected_with_its_total_thickness(
    period: int, n: int, frac: float, i0: float
) -> None:
    out = _run(_superlattice(period, n, frac, 3.0), i0, seed=2)
    sl = out["superlattice"]
    assert sl["verdict"] == "superlattice"
    assert sl["detected"] is True
    assert sl["total_thickness_nm"] == pytest.approx(period * n, rel=0.15)
    assert "Total thickness" in out["harmonic_labels"]
    # the period and repeat count are not read from the FFT
    assert math.isnan(sl["bilayer_period_nm"]) and math.isnan(sl["n_repeats"])


def test_two_repeats_are_never_claimed() -> None:
    out = _run(_superlattice(12, 2, 0.5, 3.0), 5e6, seed=2)
    assert out["superlattice"]["detected"] is False


def test_heavy_noise_claims_nothing() -> None:
    out = _run(_film(15, 8, 0.0), 1e5, seed=3)
    assert out["superlattice"]["detected"] is False


def test_peaks_below_the_q_range_resolution_are_dropped_and_listed() -> None:
    q = np.linspace(0.01, 0.30, 400)
    r = (1.0 + 0.4 * np.cos(q * 400.0)) / np.maximum(q, 1e-3) ** 4  # 40 nm
    out = reflectivity_fft(q, r / r.max(), is_neutron=True)
    lo, hi = out["thickness_limits_nm"]
    assert lo == pytest.approx(2 * math.pi / (q[-1] - q[0]) / 10)
    assert hi == pytest.approx(math.pi / (q[1] - q[0]) / 10)
    assert all(lo <= t <= hi for t in out["thicknesses_nm"])
    assert all(e["thickness_nm"] < lo or e["thickness_nm"] > hi for e in out["excluded_peaks"])


def test_no_resolvable_peak_is_refused_with_a_reason() -> None:
    q = np.linspace(0.01, 0.30, 300)
    with pytest.raises(ValueError, match="no thickness peak lies inside the resolvable range"):
        reflectivity_fft(q, np.ones_like(q) + 1e-12 * q, is_neutron=True, max_thickness_nm=2.0)


def test_x_axis_names_override_and_validate() -> None:
    q = np.linspace(0.01, 0.30, 300)
    r = (1.0 + 0.4 * np.cos(q * 400.0)) / np.maximum(q, 1e-3) ** 4
    a = reflectivity_fft(q, r / r.max(), x_axis="q_inv_angstrom")
    b = reflectivity_fft(q * 10.0, r / r.max(), x_axis="q_inv_nm")
    assert a["thicknesses_nm"][0] == pytest.approx(b["thicknesses_nm"][0])
    with pytest.raises(ValueError, match="not a 2-theta axis"):
        reflectivity_fft(q * 1000.0, r, x_axis="two_theta_deg", wavelength_a=1.5406)
    with pytest.raises(ValueError, match="negative"):
        reflectivity_fft(q - 0.05, r, x_axis="q_inv_angstrom")


def test_repeated_x_values_are_refused() -> None:
    q = np.concatenate([np.linspace(0.01, 0.1, 50), np.linspace(0.01, 0.1, 50)])
    with pytest.raises(ValueError, match="repeated values"):
        reflectivity_fft(q, np.ones_like(q), is_neutron=True)
