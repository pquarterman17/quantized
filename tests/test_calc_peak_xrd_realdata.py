"""La2NiO4 (PANalytical XRDML, Cu K-alpha1+K-alpha2, falling low-angle
background with a broad hump near 8 deg): the XRD peak search lists the real
reflections, treats the hump as background and never lists a K-alpha2 copy.

Truth: tetragonal I4/mmm, a = 3.859, c = 12.683 A (refined on ten resolved
reflections; zero shift +0.016 deg), K-alpha1 positions of every allowed
reflection whose local excess in the data is >= 8 sigma.  Reflections closer
than ~0.12 deg (105/006, 215/206, 226/305) or sitting on another reflection's
K-alpha2 position (224 under 217, 0.02 deg) are not resolvable and are not
required.  Weak 3-6 sigma reflections (002, 112, 301, 11,10) are not required.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_fit import fit_single_peak
from quantized.calc.peak_ka2 import Ka2Spec, ka2_center
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.io.registry import import_auto

pytestmark = pytest.mark.realdata

# Kα1 positions (deg) of the resolvable reflections with >= 8 sigma excess.
REQUIRED = [24.102, 28.137, 31.376, 32.810, 42.70, 43.748, 47.074, 53.561, 54.914, 55.738,
            56.043, 57.661, 58.157, 65.41, 68.396, 68.762, 76.126, 77.517, 77.948, 78.296,
            85.135, 88.434]
TOL = 0.12


@pytest.fixture()
def la2nio4(corpus_dir):
    path = corpus_dir / "panalytical" / "xrd" / "La2NiO4_1.xrdml"
    if not path.is_file():
        pytest.skip("La2NiO4_1.xrdml not in the corpus")
    d = import_auto(path)
    md = d.metadata
    spec = Ka2Spec.make(md["wavelength_a"], md["alpha2"], md["ka2_ratio"])
    assert spec is not None
    x = np.asarray(d.time, float)
    y = np.asarray(d.values, float)
    return x, (y[:, 0] if y.ndim == 2 else y), spec


@pytest.fixture()
def found(la2nio4):
    x, y, spec = la2nio4
    return find_xrd_peaks(x, y, ka2=spec)


def test_every_resolvable_reflection_is_found(found):
    peaks, _, _ = found
    centres = np.array([p["center"] for p in peaks])
    missing = [r for r in REQUIRED if np.min(np.abs(centres - r)) > TOL]
    assert missing == []


def test_weak_neighbours_of_strong_peaks_are_listed(found):
    # the cases the 0.43 deg default minimum separation used to swallow
    centres = np.array([p["center"] for p in found[0]])
    for pair in ((55.738, 56.043), (77.948, 78.296), (57.661, 58.157), (68.396, 68.762)):
        assert all(np.min(np.abs(centres - c)) <= TOL for c in pair), pair


def test_the_hump_is_background_and_says_so(found):
    peaks, _, rejected = found
    assert not any(p["center"] < 12.0 for p in peaks)  # (002) at 13.97 is a real, weak reflection
    hump = [r for r in rejected if r["center"] < 12.0]
    assert hump and hump[0]["kind"] in ("broad", "pedestal")
    assert hump[0]["reason"].startswith("treated as background")


def test_no_kalpha2_copy_is_listed(found, la2nio4):
    peaks, _, rejected = found
    spec = la2nio4[2]
    listed = np.array([p["center"] for p in peaks])
    for p in peaks:
        c2 = ka2_center(p["center"], spec)
        near = listed[(np.abs(listed - c2) < 0.04) & (listed != p["center"])]
        # a listed peak at a K-alpha2 position is a reflection only if it is NOT half the height
        for o in peaks:
            if o["center"] in near:
                assert not (0.25 <= o["height"] / p["height"] <= 1.0), (p["center"], o["center"])
    assert any(r["kind"] == "ka2" for r in rejected)  # e.g. 88.62 under 88.33


def test_doublet_fits_agree_with_an_independent_curve_fit(found, la2nio4):
    from scipy.optimize import curve_fit

    x, y, spec = la2nio4
    peaks = sorted(found[0], key=lambda p: p["center"])
    for p in peaks:
        if not any(abs(p["center"] - c) < 0.02 for c in (31.372, 43.728, 57.62, 68.82)):
            continue
        i = peaks.index(p)
        lo, hi = p["center"] - 3 * p["fwhm"], p["center"] + 3 * p["fwhm"]
        if i:
            lo = max(lo, (peaks[i - 1]["center"] + p["center"]) / 2)
        if i + 1 < len(peaks):
            hi = min(hi, (peaks[i + 1]["center"] + p["center"]) / 2)
        r = fit_single_peak(x, y, lo, hi, seed_center=p["center"], seed_fwhm=p["fwhm"],
                            model="Pseudo-Voigt", bounded=True, ka2=spec, sloped=True)
        assert r["success"] and r["doublet"]
        xm = 0.5 * (lo + hi)

        def f(xx, h, c, fw, bg, eta, sl, _xm=xm):
            def pv(cc, hh):
                u = (xx - cc) / fw
                return hh * (eta / (1 + 4 * u * u) + (1 - eta) * np.exp(-4 * np.log(2) * u * u))
            return pv(c, h) + pv(ka2_center(c, spec), spec.ratio * h) + bg + sl * (xx - _xm)

        s = (x >= lo) & (x <= hi)
        p0 = [p["height"], p["center"], p["fwhm"], y[s].min(), 0.5, 0.0]
        bnds = ([0, lo, 0.005, -np.inf, 0, -np.inf], [np.inf, hi, hi - lo, np.inf, 1, np.inf])
        po, _ = curve_fit(f, x[s], y[s], p0=p0, bounds=bnds, maxfev=20000)
        assert r["center"] == pytest.approx(po[1], abs=5e-4)
        assert r["fwhm"] == pytest.approx(po[2], rel=5e-3)
        assert r["height"] == pytest.approx(po[0], rel=5e-3)
