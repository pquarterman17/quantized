"""Real scans where the generic thresholds lost strong, real peaks (S5 sweep).

Each anchor is a peak the search must list: a 1.6e5-count line with 2 samples above
half height on a 1.3-count background (``test_scan``) with its thickness fringes,
a 0.008 deg line measured at 0.0004 deg steps, and the 1e7-count YIG peak of a
7-decade scan whose noise sits below 1e-6 of its maximum.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_ka2 import Ka2Spec
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.calc.xray_sources import ANODES
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata


def _xy(corpus_dir, rel):
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not in the corpus")
    d = import_auto(path)
    y = np.asarray(d.values, float)
    return np.asarray(d.time, float), (y[:, 0] if y.ndim == 2 else y)


def _has(peaks, c, tol=0.06):
    return any(abs(p["center"] - c) <= tol for p in peaks)


@pytest.mark.parametrize(
    "name", ["test_scan_panalytical.xrdml", "xrdtools_2theta-omega_point.xrdml"]
)
def test_the_strong_sharp_line_and_its_fringes_are_listed(corpus_dir, name):
    x, y = _xy(corpus_dir, f"panalytical/xrd/{name}")
    peaks, _, rej = find_xrd_peaks(x, y)
    for c in (22.51, 19.47, 21.05, 24.13, 25.71):
        assert _has(peaks, c), (c, [p["center"] for p in peaks])
    # nothing at 5-30 sigma may leave silently: what is not listed says why
    assert all(r["reason"] for r in rej)


def test_a_line_narrower_than_the_old_width_floor_is_listed(corpus_dir):
    x, y = _xy(corpus_dir, "panalytical/xrd/xrayutilities_omega2theta_proportional_v2.2.xrdml")
    peaks, _, _ = find_xrd_peaks(x, y)
    assert peaks, "a 0.008 deg line at 0.0004 deg steps"
    assert min(p["fwhm"] for p in peaks) < 0.01


def test_the_seven_decade_scan_lists_its_strongest_peak(corpus_dir):
    x, y = _xy(corpus_dir, "rigaku/xrd/YIG_Py_S3.raw")
    peaks, _, _ = find_xrd_peaks(x, y)
    top = max(peaks, key=lambda p: p["height"])
    assert top["height"] > 5e6 and abs(top["center"] - 69.17) < 0.05


# --- satellites and the K-alpha2 measurement (lane F9) -------------------------------------



def _cu():
    a = ANODES["Cu"]
    return Ka2Spec.make(a.ka1, a.ka2, a.ratio)


def _kinds(rej, kind):
    return sorted(round(r["center"], 2) for r in rej if r["kind"] == kind)


def test_the_gadolinium_garnet_scan_lists_reflections_and_names_every_satellite(corpus_dir):
    x, y = _xy(corpus_dir, "rigaku/xrd/s18_ggg_pt_yig.raw")
    peaks, _, rej = find_xrd_peaks(x, y, ka2=_cu())
    for c in (20.30, 41.23, 63.75, 89.50):
        assert _has(peaks, c), c
    sats = {r["center"]: r["reason"] for r in rej if r["kind"] == "satellite"}
    near = lambda c: next((v for k, v in sats.items() if abs(k - c) < 0.06), "")  # noqa: E731
    for c, line in ((18.32, "Kβ"), (37.10, "Kβ"), (57.00, "Kβ"), (79.02, "Kβ"),
                    (19.41, "W Lα1"), (84.83, "W Lα1"), (10.14, "λ/2"), (30.63, "λ/2")):
        assert line in near(c), (c, line, sats)
        assert not _has(peaks, c, 0.04)
    for c in (41.336, 89.784):
        assert not _has(peaks, c, 0.03)
    assert {41.34, 89.78} <= set(_kinds(rej, "ka2"))


def test_a_monochromated_pattern_is_fitted_as_single_peaks(corpus_dir):
    x, y = _xy(corpus_dir, "bruker/xrd/FAIRmat_2thomega.brml")
    info: dict = {}
    peaks, _, rej = find_xrd_peaks(x, y, ka2=_cu(), info=info)
    assert info["ka2"]["present"] is False
    assert peaks and not any(r["kind"] == "ka2" for r in rej)


def test_a_phase_that_is_not_a_satellite_survives_the_screen(corpus_dir):
    # BT86 24.64 deg is 6.7 % of its neighbour and the stronger 9.07 deg line has no K-beta
    x, y = _xy(corpus_dir, "bruker/xrd/xylib_BT86.raw")
    peaks, _, _ = find_xrd_peaks(x, y, ka2=_cu())
    assert _has(peaks, 24.642, 0.05)


def test_a_rocking_curve_is_tagged_and_its_peaks_still_found(corpus_dir):
    path = corpus_dir / "panalytical/xrd/mcda_omega.xrdml"
    if not path.is_file():
        pytest.skip("mcda_omega.xrdml not in the corpus")
    d = import_auto(path)
    # x is omega at a parked 2theta: not a diffraction angle (no doublet, no d from x)
    assert d.metadata["scan_kind"] == "rocking" and d.metadata["x_column_name"] == "Omega"
    assert d.metadata["two_theta_deg"] == pytest.approx(33.9475)
    x, y = np.asarray(d.time, float), np.asarray(d.values, float)[:, 0]
    peaks, _, _ = find_xrd_peaks(x, y)
    assert peaks and abs(max(peaks, key=lambda p: p["height"])["center"] - 16.97) < 0.2


def test_cu3au_keeps_its_311_broad_weak_peak(corpus_dir):
    # fcc (311) at 85.8 deg: ~20 counts on 13, 17 samples wide. Lost to the raw 4-sigma
    # prominence floor once count noise was modelled; the mean over its samples is 16 sigma.
    x, y = _xy(corpus_dir, "bruker/xrd/xylib_Cu3Au.raw")
    peaks, _, _ = find_xrd_peaks(x, y, ka2=_cu())
    for c in (41.5, 48.32, 71.0, 85.8):
        assert _has(peaks, c, 0.15), (c, [p["center"] for p in peaks])


def test_the_gadolinium_garnet_step_edge_is_not_a_peak(corpus_dir):
    # 39.646: a 0.034 deg "peak", under half the width of the 0.07-0.09 deg strong lines,
    # at the edge of a one-sample level change on the 0.8 deg wide substrate top
    x, y = _xy(corpus_dir, "rigaku/xrd/s18_ggg_pt_yig.raw")
    peaks, _, rej = find_xrd_peaks(x, y, ka2=_cu())
    assert not _has(peaks, 39.646, 0.05)
    assert any(r["kind"] == "narrow" and abs(r["center"] - 39.646) < 0.05 for r in rej)
