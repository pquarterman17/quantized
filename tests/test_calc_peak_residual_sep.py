"""A residual peak must be a neighbour, not the wing of the peak it sits beside.

Quartz (201) at 45.765 showed a 14 % "peak" 0.8 FWHM away with no valley between
them -- the tail a symmetric profile cannot follow. A neighbour at >= 1 FWHM is
kept; closer than that only if the data themselves dip between the two.
"""

from __future__ import annotations

from _xrd_synth import pattern
from quantized.calc.peak_xrd import find_xrd_peaks

FW = 0.10


def _found(sep_fwhm):
    c = 45.0
    x, y = pattern([(c, FW, 600.0), (c + sep_fwhm * FW, FW, 85.0)], ka2=False, seed=21, scale=14.0)
    peaks, _, _ = find_xrd_peaks(x, y)
    return [p["center"] for p in peaks if abs(p["center"] - c) < 1.0]


def test_a_neighbour_one_and_a_half_fwhm_away_is_listed():
    assert len(_found(1.5)) == 2


def test_a_shoulder_under_one_fwhm_without_a_valley_is_not_a_second_peak():
    assert len(_found(0.8)) == 1


def test_an_undersampled_line_does_not_grow_a_phantom_neighbour():
    # FWHM 0.014 deg at 0.02 deg steps (under one sample per FWHM) with its K-alpha2 copy:
    # the residual of such a fit is the sampling of its own top, not a second peak
    from _xrd_synth import CU

    x, y = pattern(
        [(22.5, 0.014, 1.5e5)], ka2=True, seed=6, x0=15.0, x1=30.0, dx=0.02, bg=(1.3, 0.0, 1.0)
    )
    peaks, _, _ = find_xrd_peaks(x, y, ka2=CU)
    assert [round(p["center"], 1) for p in peaks] == [22.5]
