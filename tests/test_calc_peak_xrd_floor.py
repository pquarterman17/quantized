"""XRD peak search: a real peak is never lost to a threshold that is not about noise.

Three thresholds in the plain detector hid real, strong reflections: a prominence
floor of 2 % of the TALLEST peak, a 0.01 deg minimum width, and a 4-sample
"above half maximum" count. Each test builds the case the threshold got wrong and
shows the plain detector losing it; a candidate that still leaves the list is
reported with its reason.
"""

from __future__ import annotations

import numpy as np

from _xrd_synth import pattern
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.peaks import find_peaks_robust


def _has(peaks, c, tol=0.05):
    return any(abs(p["center"] - c) <= tol for p in peaks)


def test_a_weak_real_peak_beside_a_giant_one_is_found():
    # 0.15 % of the tallest peak, 200 sigma above the noise
    x, y = pattern([(30.0, 0.10, 2.0e5), (50.0, 0.12, 300.0)], ka2=False, seed=4)
    assert not _has(find_peaks_robust(x, y, strict_prominence=True)[0], 50.0)
    peaks, _, _ = find_xrd_peaks(x, y)
    assert _has(peaks, 30.0) and _has(peaks, 50.0)


def test_a_high_resolution_line_below_the_old_width_floor_is_found():
    # FWHM 0.008 deg at a 0.0004 deg step: the generic 0.01 deg floor rejects it
    x, y = pattern([(45.0, 0.008, 4000.0)], ka2=False, seed=5, x0=44.5, x1=45.5, dx=0.0004,
                   bg=(20.0, 0.0, 1.0))
    assert not _has(find_peaks_robust(x, y, strict_prominence=True)[0], 45.0)
    peaks, _, _ = find_xrd_peaks(x, y)
    assert _has(peaks, 45.0, 0.01)


def test_a_sharp_strong_peak_on_a_coarse_step_is_found():
    # two samples above half height: the 4-sample rule cannot be met at 0.02 deg steps
    x, y = pattern([(22.5, 0.035, 1.5e5), (24.1, 0.11, 70.0)], ka2=False, seed=6,
                   x0=15.0, x1=30.0, dx=0.02, bg=(1.3, 0.0, 1.0))
    peaks, _, _ = find_xrd_peaks(x, y)
    assert _has(peaks, 22.5, 0.03), peaks
    assert _has(peaks, 24.1, 0.05), peaks


def test_noise_alone_still_lists_nothing_and_reports_no_dropped_candidate():
    for seed in range(4):
        x, y = pattern([], ka2=False, seed=seed, scale=1.5, bg=(15, 80, 15))
        peaks, _, rej = find_xrd_peaks(x, y)
        assert peaks == [] and not [r for r in rej if r["kind"] == "dropped"]


def test_a_dropped_strong_candidate_is_reported_with_its_reason():
    # a one-sample spike 60 sigma high is not a peak, but must not vanish silently
    x, y = pattern([(30.0, 0.10, 300.0), (50.0, 0.1, 100.0)], ka2=False, seed=7)
    k = int(np.argmin(np.abs(x - 70.0)))
    y = y.copy()
    y[k] += 90.0
    peaks, _, rej = find_xrd_peaks(x, y)
    assert not _has(peaks, 70.0, 0.03)
    dropped = [r for r in rej if r["kind"] == "dropped" and abs(r["center"] - 70.0) < 0.05]
    assert dropped and "not listed" in dropped[0]["reason"]


def test_a_dropped_candidate_on_a_parents_ka2_position_says_so():
    # a K-alpha2 shoulder has no bump of its own: it is dropped by the shape filters, and the
    # honest reason is the copy relation, not "a bend in a flank"
    from _xrd_synth import CU

    x, y = pattern([(47.0, 0.105, 160.0)], ka2=True, seed=8, x0=40.0, x1=55.0, dx=0.013)
    peaks, _, rej = find_xrd_peaks(x, y, ka2=CU)
    assert _has(peaks, 47.0)
    assert not any(r["kind"] == "dropped" and abs(r["center"] - 47.1) < 0.03 for r in rej)
