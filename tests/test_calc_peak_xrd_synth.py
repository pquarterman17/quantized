"""XRD peak search on synthetic patterns with known truth: the false peaks the
falling low-angle background and hump produce, the K-alpha2 copies, and weak
peaks beside strong ones. One test per mechanism, each also showing what the
plain detector does so the mechanism is the reason for the change."""

from __future__ import annotations

import numpy as np
import pytest

from _xrd_synth import BASE, CU, fwhm_at, pattern
from quantized.calc.peak_ka2 import ka2_center
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.peaks import find_peaks_robust

TOL = 0.08


def _hits(found, truth):
    return [any(abs(p["center"] - c) <= TOL for p in found) for c in truth]


def test_noise_on_a_falling_background_is_not_a_peak():
    plain = fp = 0
    for seed in range(4):
        x, y = pattern([], seed=seed, scale=1.5, bg=(15, 80, 15))
        plain += len(find_peaks_robust(x, y, strict_prominence=True)[0])
        fp += len(find_xrd_peaks(x, y, ka2=CU)[0])
    assert plain >= 3  # the global-sigma detector does pick noise there
    assert fp == 0


def test_every_isolated_peak_is_found_at_its_position():
    x, y = pattern(BASE, ka2=False, seed=1)
    found, _, rej = find_xrd_peaks(x, y)
    assert all(_hits(found, [c for c, _, _ in BASE]))
    assert len(found) == len(BASE) and rej == []


def test_ka2_copies_are_not_listed_but_are_reported():
    # sharp high-angle peaks: their K-alpha2 copies (0.15-0.26 deg up) are resolved,
    # so the plain detector lists each reflection twice.
    peaks = [(30, 0.07, 300.0), (60, 0.07, 300.0), (75, 0.08, 250.0), (85, 0.08, 200.0)]
    x, y = pattern(peaks, ka2=True, seed=2)
    with_copies, _, _ = find_xrd_peaks(x, y)
    found, _, rej = find_xrd_peaks(x, y, ka2=CU)
    assert len(with_copies) == 2 * len(peaks) - 1  # all but the unresolved 30 deg copy
    assert len(found) == len(peaks) and all(_hits(found, [c for c, _, _ in peaks]))
    rej = [r for r in rej if r["kind"] == "ka2"]  # a noise bump may also be reported
    assert rej
    for r in rej:
        assert r["center"] == pytest.approx(ka2_center(r["parentCenter"], CU), abs=0.05)


def test_the_broad_hump_is_background_not_a_peak():
    x, y = pattern(BASE, seed=3, hump=(7.6, 5.7, 25.0))
    found, _, rej = find_xrd_peaks(x, y, ka2=CU)
    assert len(found) == len(BASE) and all(_hits(found, [c for c, _, _ in BASE]))
    assert not any(p["center"] < 15 for p in found)
    assert any(r["kind"] in ("broad", "pedestal") and r["center"] < 15 for r in rej)


def test_a_weak_peak_on_a_strong_peaks_flank_is_found():
    # strong 400 at 45, weak 1:10 at 45.4 (about 2 FWHM away): the 0.43 deg default
    # minimum separation drops it, the resolution-based one keeps it.
    peaks = [(30, fwhm_at(30), 300.0), (45.0, fwhm_at(45), 400.0), (45.4, fwhm_at(45), 40.0),
             (60, fwhm_at(60), 200.0)]
    hit = 0
    for seed in range(4):
        x, y = pattern(peaks, seed=seed)
        found, _, _ = find_xrd_peaks(x, y, ka2=CU)
        plain, _ = find_peaks_robust(x, y, strict_prominence=True)
        hit += any(abs(p["center"] - 45.4) < TOL for p in found)
        assert not any(abs(p["center"] - 45.4) < TOL for p in plain)
    assert hit >= 3


def test_a_weak_peak_hidden_in_a_ka2_shoulder_is_found_by_the_residual_search():
    # strong 400 at 60 and a 1:10 neighbour 0.4 deg up: its flank is the strong
    # peak's K-alpha2 tail, so there is no valley for the plain search.
    peaks = [(30, fwhm_at(30), 300.0), (60.0, fwhm_at(60), 400.0), (60.4, fwhm_at(60), 40.0),
             (75, fwhm_at(75), 100.0)]
    hit = 0
    for seed in range(4):
        x, y = pattern(peaks, seed=seed)
        found, _, _ = find_xrd_peaks(x, y, ka2=CU)
        hit += any(abs(p["center"] - 60.4) < TOL for p in found)
        assert len(found) <= len(peaks)  # no false additions
    assert hit >= 3


def test_profile_misfit_of_a_strong_peak_is_not_a_peak():
    # a strong narrow-core peak: the residual of a symmetric pseudo-Voigt fit
    # has structure at its own top, which must not become a second peak.
    x, y = pattern([(30, 0.10, 800.0), (50, 0.12, 500.0)], seed=9)
    found, _, _ = find_xrd_peaks(x, y, ka2=CU)
    assert len(found) == 2


def test_default_detector_is_unchanged_without_the_xrd_options():
    x, y = pattern(BASE, ka2=False, seed=1)
    a, bga = find_peaks_robust(x, y, strict_prominence=True)
    b, bgb = find_peaks_robust(x, y, strict_prominence=True, resolve_neighbours=False,
                               noise_model="constant")
    assert repr(a) == repr(b) and np.array_equal(bga, bgb)  # repr: the area is NaN


def test_a_marginal_peak_on_noisy_raw_counts_is_still_found():
    # Cu3Au-like: raw counts, ~18 count background, a 5-sigma (311) at 85.8 deg. The count-noise
    # threshold applies to the prominence and the matched filter, not to the single highest
    # sample, and a noisy top is not cut to 2 samples above half by one noise dip.
    hit = 0
    for seed in range(10):
        peaks = [(41.5, 0.12, 115.0), (48.3, 0.2, 40.0), (71.0, 0.2, 40.0), (85.8, 0.10, 22.0)]
        x, y = pattern(peaks, ka2=False, scale=1.0, bg=(14.0, 40.0, 10.0), x0=22, x1=100,
                       dx=0.02, seed=seed)
        found, _, _ = find_xrd_peaks(x, y)
        hit += any(abs(p["center"] - 85.8) < 0.1 for p in found)
    assert hit >= 8


def test_the_wing_of_a_very_strong_peak_is_not_a_second_peak():
    # 2e6-count film peak: narrow core + broad wing, which a symmetric pseudo-Voigt cannot
    # follow. The data fall monotonically on the flank, so neither the maximum search nor
    # the residual search may list a 0.3 % "peak" there.
    from _xrd_synth import _pv

    x = np.arange(10, 60, 0.005)
    lam = 20 + 1.8e6 * _pv(x, 41.2, 0.07, 0.5) + 0.35e6 * _pv(x, 41.2, 0.45, 1.0)
    y = np.random.default_rng(1).poisson(lam).astype(float)
    found, _, _ = find_xrd_peaks(x, y)
    assert [round(p["center"], 1) for p in found] == [41.2]
