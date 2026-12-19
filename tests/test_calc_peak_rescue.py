"""Broad weak peaks on count data, and the resolution screen for weak spikes.

A broad weak peak on low counts has raw samples only 3-4 sigma above their neighbours (each
carries its own counting noise) though its MEAN is far above the noise: the raw prominence
floor loses it (Cu3Au (311), ~20 counts on 13) and ``rescue_broad`` lists it. A weak
candidate narrower than half the narrowest strong peak is below the instrument resolution
(a noise spike or a detector-step edge) and is reported, not listed.
"""

from __future__ import annotations

import numpy as np

from _xrd_synth import pattern
from quantized.calc.peak_rescue import RESCUE_SNR, rescue_broad
from quantized.calc.peak_resolution import screen_narrow
from quantized.calc.peak_xrd import find_xrd_peaks


def _low_count(extra):
    base = [(30.0, 0.30, 120.0), (45.0, 0.33, 60.0), (60.0, 0.36, 50.0), *extra]
    return pattern(base, ka2=False, seed=31, scale=0.35, bg=(12.0, 0.0, 1.0), x0=20.0, x1=100.0,
                   dx=0.02)


def test_a_broad_weak_peak_on_low_counts_is_listed_only_through_its_mean():
    x, y = _low_count([(85.0, 1.0, 9.0)])
    peaks, _, rej = find_xrd_peaks(x, y)
    assert any(abs(p["center"] - 85.0) < 0.3 for p in peaks), (peaks, rej)


def test_a_flat_noisy_pattern_rescues_nothing():
    for seed in range(4):
        x, y = pattern([], ka2=False, seed=seed, scale=0.35, bg=(12.0, 0.0, 1.0), x0=20.0, x1=100.0,
                       dx=0.02)
        peaks, _, rej = find_xrd_peaks(x, y)
        assert peaks == [] and not [r for r in rej if r["kind"] == "dropped"]


def test_a_bump_below_the_listing_sigma_is_reported_not_listed():
    x, y = _low_count([(85.0, 1.0, 3.0)])
    res = np.asarray(y - np.median(y))
    sigma = np.full(x.size, float(np.std(np.diff(y)) / np.sqrt(2)))
    drops = [{"center": 85.0, "height": 1.0, "prominence": 1.0, "snr": 3.5,
              "reason": "prominence below the floor"}]
    top = [{"center": 30.0, "fwhm": 0.3, "height": 100.0}]
    listed, reported = rescue_broad(x, res, sigma, drops, top)
    assert not listed or all(p["localSNR"] >= RESCUE_SNR for p in listed)
    assert all("not listed" in r["reason"] for r in reported)


def test_a_weak_spike_narrower_than_the_resolution_is_screened():
    mk = lambda c, w, h: {"center": c, "fwhm": w, "height": h}  # noqa: E731
    peaks = [mk(20, 0.07, 1000), mk(40, 0.08, 800), mk(60, 0.09, 600), mk(30, 0.03, 20)]
    kept, rej = screen_narrow(peaks)
    assert [p["center"] for p in kept] == [20, 40, 60] and rej[0]["kind"] == "narrow"
    assert "resolution" in rej[0]["reason"]


def test_a_strong_or_wide_candidate_and_a_short_reference_are_never_screened():
    mk = lambda c, w, h: {"center": c, "fwhm": w, "height": h}  # noqa: E731
    base = [mk(20, 0.07, 1000), mk(40, 0.08, 800), mk(60, 0.09, 600)]
    assert len(screen_narrow([*base, mk(30, 0.03, 500)])[0]) == 4  # strong: not judged
    assert len(screen_narrow([*base, mk(30, 0.30, 20)])[0]) == 4  # wide weak: not judged here
    assert len(screen_narrow([base[0], base[1], mk(30, 0.03, 20)])[0]) == 3  # too few references

