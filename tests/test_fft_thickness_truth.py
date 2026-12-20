"""Film-thickness FFT against a kinematic Laue film + substrate truth model.

The model (independent of the app): N film layers of spacing 2.06 A summed
coherently with a semi-infinite absorbing substrate (spacing 2.00 A), plus a flat
background and Poisson noise. Before the fix a window holding the Bragg peaks gave
6.9 nm for a 93 nm and a 206 nm film alike (the film-substrate peak spacing) and a
flat noise floor gave a 169 nm "thickness".
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.reductions import fft_thickness

LAM = 1.5406
DF, DS = 2.06, 2.00


def _scan(t_nm, lo, hi, step, *, film=True, sub=True, peak=3e4, bg=3.0, seed=1):
    tt = np.arange(lo, hi + step / 2, step)
    q = 4 * math.pi / LAM * np.sin(np.deg2rad(tt / 2))
    n = max(int(round(t_nm * 10 / DF)), 1)
    x = q * DF
    with np.errstate(all="ignore"):
        a = (1 - np.exp(1j * x * n)) / (1 - np.exp(1j * x))
    a = np.where(np.abs(1 - np.exp(1j * x)) < 1e-12, n, a) if film else 0 * a
    if sub:
        z = np.exp(-1j * q * DS - 0.0006)
        a = a + 4.5 * n * 0.0006 * z / (1 - z)
    inten = np.abs(a) ** 2 / n**2 * peak + bg
    return tt, np.random.default_rng(seed).poisson(inten).astype(float)


@pytest.mark.parametrize("t", [20.0, 50.0, 92.7, 150.0, 206.0, 300.0])
@pytest.mark.parametrize("window", [(40.0, 50.5), (41.0, 47.0)])
def test_thickness_with_bragg_peaks_in_the_window(t: float, window: tuple[float, float]) -> None:
    tt, y = _scan(t, *window, 0.01)
    r = fft_thickness(tt, y, LAM, max_thickness_nm=500.0)
    assert r["thickness_nm"] == pytest.approx(t, rel=0.04)
    assert len(r["bragg_peaks_q"]) >= 1
    assert r["peak_to_floor"] >= 7.0


def test_the_film_substrate_spacing_is_not_a_thickness() -> None:
    for t in (92.7, 206.0):
        tt, y = _scan(t, 40.0, 50.5, 0.01)
        assert abs(fft_thickness(tt, y, LAM, max_thickness_nm=500.0)["thickness_nm"] - 6.9) > 3.0


@pytest.mark.parametrize(
    "kw", [dict(film=False), dict(film=False, sub=False), dict(film=False, bg=2000.0, sub=False)]
)
def test_no_film_is_refused(kw: dict) -> None:
    for seed in range(8):
        tt, y = _scan(50.0, 40.0, 50.5, 0.01, seed=seed, **kw)
        with pytest.raises(ValueError, match="no fringes found"):
            fft_thickness(tt, y, LAM, max_thickness_nm=500.0)


def test_fewer_than_four_periods_is_refused() -> None:
    tt, y = _scan(3.0, 38.0, 50.0, 0.01, sub=False)
    with pytest.raises(ValueError, match="no fringes found"):
        fft_thickness(tt, y, LAM, max_thickness_nm=500.0)


def test_fringes_on_one_side_of_the_peak() -> None:
    tt, y = _scan(92.7, 40.0, 43.6, 0.005, peak=3e5)
    assert fft_thickness(tt, y, LAM, max_thickness_nm=500.0)["thickness_nm"] == pytest.approx(
        92.7, rel=0.03
    )


def test_a_range_spanning_unrelated_reflections_is_refused() -> None:
    tt, y = _scan(50.0, 10.0, 90.0, 0.02)
    with pytest.raises(ValueError, match="unrelated reflections"):
        fft_thickness(tt, y, LAM, max_thickness_nm=500.0)
