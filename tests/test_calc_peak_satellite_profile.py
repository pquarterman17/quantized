"""A satellite has its parent's profile: the width test, the residual-stage screen and the
shape check on a candidate the detector dropped (no fitted width to compare)."""

from __future__ import annotations

import numpy as np
import pytest

from _xrd_synth import CU, fwhm_at, pattern
from quantized.calc.peak_residual import add_residual_peaks
from quantized.calc.peak_satellites import (
    WIDTH_HI,
    WIDTH_LO,
    satellite_center,
    satellite_veto,
    screen_satellites,
    width_consistent,
)
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.peak_xrd_drops import BUMP_CONTRAST, bump_contrast, report_dropped
from quantized.calc.xray_sources import ANODES, satellite_lines

L1 = CU.l1
KB = ANODES["Cu"].kb


def test_a_sharp_film_peak_is_not_the_copy_of_a_broad_parent():
    # YIG_Py_S3: a 0.84 deg parent, film peaks 0.28 and 0.43 deg wide near its K-beta
    # and W L-alpha1 positions; the tolerance (1.5 x 0.84) alone calls them satellites
    c = satellite_center(40.0, L1, KB)
    parent = {"center": 40.0, "fwhm": 0.84, "height": 10000.0}
    sharp = {"center": c - 0.4, "fwhm": 0.28, "height": 40.0}
    same = {"center": c - 0.4, "fwhm": 0.8, "height": 40.0}
    lines = satellite_lines(L1)
    assert screen_satellites([parent, sharp], lines, L1, 0.005)[1] == []
    assert len(screen_satellites([parent, same], lines, L1, 0.005)[1]) == 1


def test_width_band_edges_follow_the_line_and_skip_edges_and_unmeasured_widths():
    assert width_consistent(0.1, 0.1, KB, L1)
    assert not width_consistent(WIDTH_LO * KB / L1 * 0.1 * 0.9, 0.1, KB, L1)
    assert not width_consistent(WIDTH_HI * 0.1 * 1.1, 0.1, KB, L1)
    assert width_consistent(float("nan"), 0.1, KB, L1)
    assert width_consistent(0.001, 0.1, KB, L1, edge=True)


def _pair(ratio, fw_sat):
    c = satellite_center(40.0, L1, KB)
    x, y = pattern([(40.0, 0.10, 4000.0), (c, fw_sat, 4000.0 * ratio), (70.0, 0.12, 600.0)],
                   ka2=False, seed=4)
    return x, y, c


def test_the_residual_stage_screens_a_satellite_it_finds():
    # a Kbeta copy on the flank of a weak line (so the cluster's own tallest is small) has no
    # valley of its own: the residual search finds it, and the satellite screen must name it
    c = satellite_center(40.0, L1, KB)
    x, y = pattern([(40.0, 0.10, 4000.0), (c, 0.10, 18.0), (c + 0.2, 0.10, 80.0),
                    (70.0, 0.12, 500.0)], ka2=False, seed=5)
    peaks, _, rej = find_xrd_peaks(x, y, wavelength=L1)
    assert not any(abs(p["center"] - c) < 0.06 for p in peaks)
    assert any(abs(r["center"] - c) < 0.06 and r["kind"] == "satellite" for r in rej)


def test_the_veto_hook_lists_what_it_does_not_veto():
    x, y = pattern([(40.0, 0.10, 400.0), (40.2, 0.10, 40.0)], ka2=False, seed=1)
    base = [{"center": 40.0, "fwhm": 0.10, "height": 400.0, "area": 0.0, "xRange": [],
             "status": "auto", "bg": 0.0, "model": "", "eta": float("nan"),
             "prominence": 400.0, "localSNR": 100.0}]
    bg = np.zeros_like(x)
    sigma = np.full_like(x, 1.5)
    seen: list[dict] = []
    out = add_residual_peaks(x, y, bg, base, spec=None, sigma=sigma, smooth_pts=9,
                             veto=lambda cand, kept: seen.append(cand) or None)
    assert seen and len(out) == 2
    rej: list[dict] = []
    out = add_residual_peaks(x, y, bg, base, spec=None, sigma=sigma, smooth_pts=9,
                             veto=lambda cand, kept: {"center": cand["center"]}, rejected=rej)
    assert len(out) == 1 and len(rej) == 1


def test_veto_names_a_satellite_by_position_width_and_height():
    veto = satellite_veto(satellite_lines(L1), L1, 0.013)
    parent = {"center": 40.0, "fwhm": 0.1, "height": 4000.0}
    c = satellite_center(40.0, L1, KB)
    assert veto({"center": c, "fwhm": 0.1, "height": 10.0}, [parent])["kind"] == "satellite"
    assert veto({"center": c, "fwhm": 0.1, "height": 400.0}, [parent]) is None
    assert veto({"center": c, "fwhm": 0.02, "height": 10.0}, [parent]) is None


def test_a_flank_bend_on_a_satellite_position_keeps_the_detectors_reason():
    # a smooth ramp (no bump) at W L-alpha1 of a strong peak: "a bend in a flank", not a copy
    x = np.arange(38.0, 43.0, 0.005)
    ramp = np.clip((x - 38.5) * 60000.0, 0.0, 60000.0)
    peak = 2.2e6 * 1.0 / (1 + 4 * ((x - 41.226) / 0.07) ** 2)
    r = ramp + peak
    parent = {"center": 41.226, "fwhm": 0.07, "height": 2.2e6}
    c = satellite_center(41.226, L1, 1.47639)
    entry = {"center": c, "height": 40000.0, "snr": 30.0,
             "reason": "a bend in a flank, not a bump of the data"}
    out = report_dropped([entry], [parent], [], lines=satellite_lines(L1), wavelength=L1,
                         dx=0.005, profile=(x, r))
    assert out and out[0]["kind"] == "dropped" and "bend in a flank" in out[0]["reason"]
    assert bump_contrast(x, r, c, 0.07) < BUMP_CONTRAST * 40000.0


def test_a_real_bump_on_a_satellite_position_is_still_called_one():
    x = np.arange(38.0, 43.0, 0.005)
    c = satellite_center(41.226, L1, 1.47639)
    r = 2.2e6 / (1 + 4 * ((x - 41.226) / 0.07) ** 2) + 40000.0 / (1 + 4 * ((x - c) / 0.07) ** 2)
    parent = {"center": 41.226, "fwhm": 0.07, "height": 2.2e6}
    entry = {"center": c, "height": 40000.0, "snr": 30.0, "reason": "did not stand out"}
    out = report_dropped([entry], [parent], [], lines=satellite_lines(L1), wavelength=L1,
                         dx=0.005, profile=(x, r))
    assert out[0]["kind"] == "satellite" and "W Lα1" in out[0]["reason"]


@pytest.mark.parametrize("d", [-2.0, -1.5, 1.5])
def test_a_weak_neighbour_one_and_a_half_fwhm_off_a_strong_peak_is_found(d):
    # the best-scoring MAXIMUM of the residual is tried, not the raw score argmax (which beside
    # a strong peak sits on the slope of the shoulder). No false peak may come with it.
    c0 = 35.0
    fw = fwhm_at(c0)
    hit = 0
    for seed in range(6):
        truth = [(20, fwhm_at(20), 200.0), (c0, fw, 400.0), (c0 + d * fw, fw, 40.0),
                 (60, fwhm_at(60), 150.0)]
        x, y = pattern(truth, seed=seed)
        found, _, _ = find_xrd_peaks(x, y, ka2=CU)
        hit += any(abs(p["center"] - truth[2][0]) < 0.5 * fw for p in found)
        assert len(found) == len(truth)
    assert hit >= 5
