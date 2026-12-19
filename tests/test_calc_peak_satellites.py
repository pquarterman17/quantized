"""Satellite screen and the "is there a K-alpha2 in this pattern?" measurement.

A strong reflection has weak copies at the angles Bragg's law gives the other
source lines for ITS d-spacing (K-beta, tungsten L-alpha, lambda/2). They are
removed only when small against the parent; anything stronger is a reflection of
its own. On a pattern with no K-alpha2 (monochromated) the K-alpha2 screen and
tied doublet must not be applied.
"""

from __future__ import annotations

import numpy as np
import pytest

from _xrd_synth import BASE, CU, fwhm_at, pattern
from quantized.calc.peak_ka2 import ka2_center
from quantized.calc.peak_satellites import SATELLITE_MAX_RATIO, satellite_center, screen_satellites
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.xray_sources import ANODES, satellite_lines

L1 = CU.l1
KB = ANODES["Cu"].kb


def _with_satellite(ratio, line_lambda, parent=40.0, extra=()):
    c = satellite_center(parent, L1, line_lambda)
    peaks = [(parent, fwhm_at(parent), 4000.0), (c, fwhm_at(c), 4000.0 * ratio), *extra]
    x, y = pattern(peaks, ka2=False, seed=11)
    return x, y, c


@pytest.mark.parametrize(("label", "lam"), [("Cu Kβ", KB), ("W Lα1", 1.47639), ("λ/2", L1 / 2)])
def test_a_weak_copy_at_a_bragg_position_is_a_satellite(label, lam):
    x, y, c = _with_satellite(0.004, lam)
    peaks, _, rej = find_xrd_peaks(x, y, wavelength=L1)
    assert not any(abs(p["center"] - c) < 0.05 for p in peaks)
    sat = [r for r in rej if r["kind"] == "satellite" and abs(r["center"] - c) < 0.06]
    assert sat and label in sat[0]["reason"] and "peak at 39.99" in sat[0]["reason"]
    assert any(abs(p["center"] - 40.0) < 0.05 for p in peaks)


def test_without_the_screen_the_satellite_is_listed():
    x, y, c = _with_satellite(0.004, KB)
    peaks, _, _ = find_xrd_peaks(x, y)  # no wavelength: no source lines known
    assert any(abs(p["center"] - c) < 0.06 for p in peaks)


def test_a_candidate_stronger_than_any_satellite_is_kept():
    # a real phase at the K-beta position, 15 % of the parent: fail closed
    x, y, c = _with_satellite(0.15, KB)
    peaks, _, rej = find_xrd_peaks(x, y, wavelength=L1)
    assert any(abs(p["center"] - c) < 0.06 for p in peaks)
    assert not any(r["kind"] == "satellite" for r in rej)
    assert 0.15 > SATELLITE_MAX_RATIO


def test_the_satellite_position_follows_the_parent_d_spacing():
    # no fixed offset: the same K-beta moves with the parent
    a, b = satellite_center(30.0, L1, KB), satellite_center(80.0, L1, KB)
    assert (30.0 - a) != pytest.approx(80.0 - b, abs=0.5)
    d = L1 / (2 * np.sin(np.radians(40.0)))
    assert 2 * np.degrees(np.arcsin(KB / (2 * d))) == pytest.approx(satellite_center(80.0, L1, KB))


def test_an_unknown_wavelength_has_no_kbeta_but_keeps_the_others():
    labels = [n for n, _ in satellite_lines(1.234)]
    assert "λ/2" in labels and not any("Kβ" in n and n.startswith(("Cu", "Co")) for n in labels)
    assert any("Kβ" in n for n, _ in satellite_lines(1.5406))


def test_screen_never_uses_a_removed_satellite_as_a_parent():
    peaks = [
        {"center": 40.0, "fwhm": 0.1, "height": 1000.0},
        {"center": satellite_center(40.0, L1, KB), "fwhm": 0.1, "height": 10.0},
    ]
    kept, rej = screen_satellites(peaks, satellite_lines(L1), L1, 0.013)
    assert [p["center"] for p in kept] == [40.0] and len(rej) == 1


def test_a_pattern_without_ka2_is_not_treated_as_a_doublet():
    # monochromated data, the file still names both lines; a real peak sits where the
    # parent's K-alpha2 copy would be (0.5 of its height)
    c1 = 60.0
    pk = [(c1, 0.07, 400.0), (ka2_center(c1, CU) + 0.0, 0.07, 200.0), (28.0, 0.1, 300.0),
          (44.0, 0.1, 350.0), (75.0, 0.09, 300.0), (85.0, 0.09, 250.0)]
    x, y = pattern(pk, ka2=False, seed=12)
    info: dict = {}
    peaks, _, rej = find_xrd_peaks(x, y, ka2=CU, info=info)
    assert info["ka2"]["present"] is False
    assert any(abs(p["center"] - ka2_center(c1, CU)) < 0.05 for p in peaks)
    assert not any(r["kind"] == "ka2" for r in rej)


def test_a_pattern_with_ka2_measures_it_and_still_screens_the_copies():
    pk = [(30.0, 0.07, 300.0), (60.0, 0.07, 300.0), (75.0, 0.08, 250.0), (85.0, 0.08, 200.0)]
    x, y = pattern(pk, ka2=True, seed=2)
    info: dict = {}
    peaks, _, rej = find_xrd_peaks(x, y, ka2=CU, info=info)
    assert info["ka2"]["present"] is True and info["ka2"]["ratio"] == pytest.approx(0.5, abs=0.12)
    assert len(peaks) == len(pk) and any(r["kind"] == "ka2" for r in rej)


def test_the_base_pattern_stays_complete_with_the_satellite_screen_on():
    x, y = pattern(BASE, seed=3)
    peaks, _, _ = find_xrd_peaks(x, y, ka2=CU)
    assert len(peaks) == len(BASE)


def test_the_tolerance_follows_the_parent_width_and_the_displacement_term_is_small():
    from quantized.calc.peak_satellites import position_tolerance

    narrow = position_tolerance(26.6, 24.0, 0.05, 0.013)
    wide = position_tolerance(26.6, 24.0, 0.20, 0.013)
    assert wide > 3 * narrow * 0.9 and narrow >= 1.5 * 0.05
    # displacement + natural width add well under 0.02 deg on top of the profile term
    assert position_tolerance(26.6, 24.0, 0.1, 0.013) - 0.15 < 0.02
    edge = position_tolerance(26.6, 25.7, 0.1, 0.013, edge=True)
    assert edge < position_tolerance(26.6, 25.7, 0.1, 0.013)


def test_the_filter_edge_and_the_lambda_over_three_harmonic_are_source_lines():
    labels = [n for n, _ in satellite_lines(1.5406)]
    assert "Ni filter K edge" in labels and "λ/3" in labels and "λ/2" in labels
    assert not any("edge" in n for n, _ in satellite_lines(1.234))


def test_a_satellite_a_little_off_its_bragg_position_is_still_one_but_a_big_one_is_kept():
    off = satellite_center(40.0, L1, KB) - 0.09  # about one parent FWHM below the line
    peaks = [
        {"center": 40.0, "fwhm": 0.09, "height": 1000.0},
        {"center": off, "fwhm": 0.1, "height": 5.0},
    ]
    assert len(screen_satellites(peaks, satellite_lines(L1), L1, 0.013)[1]) == 1
    peaks[1]["height"] = 150.0  # 15 %: more than any satellite can carry
    assert screen_satellites(peaks, satellite_lines(L1), L1, 0.013)[1] == []
