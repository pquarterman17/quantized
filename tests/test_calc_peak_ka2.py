"""K-alpha1 / K-alpha2 doublet geometry, the K-alpha2 candidate screen and the
tied-doublet fits (single and joint)."""

from __future__ import annotations

import numpy as np
import pytest

from _xrd_synth import CU, pattern
from quantized.calc.peak_fit import fit_single_peak
from quantized.calc.peak_ka2 import Ka2Spec, doublet_eval, ka2_center, screen_ka2
from quantized.calc.peak_multifit import fit_multi_peak


def test_ka2_center_is_the_bragg_law_position():
    # La2NiO4 (213): the K-alpha2 copy of 57.674 sits +0.157 deg higher.
    assert ka2_center(57.674, CU) == pytest.approx(57.831, abs=0.002)
    # The shift grows with angle: ~0.08 deg at 30, ~0.28 at 88.
    assert ka2_center(30.0, CU) - 30.0 == pytest.approx(0.0763, abs=0.002)
    assert ka2_center(88.331, CU) - 88.331 == pytest.approx(0.277, abs=0.003)


def test_spec_make_needs_two_plausible_lines():
    assert Ka2Spec.make(1.5406, 1.5444, None) == Ka2Spec(1.5406, 1.5444, 0.5)
    assert Ka2Spec.make(1.5406, 1.5444, 0.48).ratio == 0.48
    assert Ka2Spec.make(1.5406, None) is None
    assert Ka2Spec.make(1.5444, 1.5406) is None  # alpha2 must be the longer line
    assert Ka2Spec.make(1.5406, 9.0) is None
    assert Ka2Spec.make(1.5406, 1.5444, 7.0).ratio == 0.5  # nonsense ratio -> default


def test_doublet_eval_counts_the_background_once():
    def single(p, x):  # [h, c, fw, bg]
        return p[0] / (1 + 4 * ((x - p[1]) / p[2]) ** 2) + p[3]

    x = np.linspace(50.0, 60.0, 4001)
    p = np.array([100.0, 55.0, 0.2, 10.0])
    y = doublet_eval(single, 3, CU)(p, x)
    c2 = ka2_center(55.0, CU)
    tail = 50.0 / (1 + 4 * ((55.0 - c2) / 0.2) ** 2)
    assert y[np.argmin(abs(x - 55.0))] == pytest.approx(110.0 + tail, rel=1e-6)
    assert y[np.argmin(abs(x - c2))] > 10.0 + 50.0  # the copy is half the height
    assert y[0] == pytest.approx(10.0, abs=0.2)


def _peak(c, h, fw=0.15):
    return {"center": c, "fwhm": fw, "height": h}


def test_screen_removes_a_copy_with_its_reason_and_keeps_everything_else():
    c2 = ka2_center(40.0, CU)
    peaks = [_peak(40.0, 100.0), _peak(c2, 50.0), _peak(c2 + 0.5, 50.0), _peak(c2 + 0.001, 2.0)]
    kept, rej = screen_ka2(peaks, CU, 0.013)
    assert [p["center"] for p in kept] == [40.0, c2 + 0.5, c2 + 0.001]
    assert len(rej) == 1 and rej[0]["kind"] == "ka2"
    assert "Kα2 copy of the peak at 40.000" in rej[0]["reason"] and rej[0]["parentCenter"] == 40.0


def test_a_copy_is_never_a_parent():
    # B is A's copy; C sits where B's "copy" would be: C is not removed on B's account.
    b = ka2_center(40.0, CU)
    c = ka2_center(b, CU)
    kept, rej = screen_ka2([_peak(40.0, 100.0), _peak(b, 50.0), _peak(c, 25.0)], CU, 0.013)
    assert [p["center"] for p in kept] == [40.0, c]
    assert [r["center"] for r in rej] == [b]


def _doublet_window(seed=3):
    x, y = pattern([(57.6, 0.15, 110.0)], seed=seed, x0=56.5, x1=58.8)
    return x, y


def test_doublet_fit_recovers_the_ka1_peak_where_the_plain_fit_is_biased():
    x, y = _doublet_window()
    kw = {"seed_center": 57.6, "seed_fwhm": 0.2, "model": "Pseudo-Voigt", "bounded": True}
    plain = fit_single_peak(x, y, 56.9, 58.4, **kw)
    both = fit_single_peak(x, y, 56.9, 58.4, ka2=CU, **kw)
    assert both["success"] and both["doublet"] and not plain["doublet"]
    assert both["center"] == pytest.approx(57.6, abs=0.01)
    assert both["fwhm"] == pytest.approx(0.15, rel=0.1)
    assert plain["center"] - 57.6 > 0.02  # the K-alpha2 shoulder drags a plain fit up
    assert plain["fwhm"] > 1.3 * both["fwhm"]


def test_doublet_fit_matches_an_independent_scipy_curve_fit():
    from scipy.optimize import curve_fit

    x, y = _doublet_window()
    lo, hi = 56.9, 58.4
    r = fit_single_peak(x, y, lo, hi, seed_center=57.6, seed_fwhm=0.2, model="Pseudo-Voigt",
                        bounded=True, ka2=CU)

    def f(xx, h, c, fw, bg, eta):
        def pv(cc, hh):
            u = (xx - cc) / fw
            return hh * (eta / (1 + 4 * u * u) + (1 - eta) * np.exp(-4 * np.log(2) * u * u))
        return pv(c, h) + pv(ka2_center(c, CU), CU.ratio * h) + bg

    s = (x >= lo) & (x <= hi)
    po, _ = curve_fit(f, x[s], y[s], p0=[100, 57.6, 0.2, 15, 0.5],
                      bounds=([0, lo, 0.005, -np.inf, 0], [np.inf, hi, hi - lo, np.inf, 1]))
    assert r["center"] == pytest.approx(po[1], abs=2e-4)
    assert r["fwhm"] == pytest.approx(po[2], rel=2e-3)
    assert r["height"] == pytest.approx(po[0], rel=2e-3)


def test_joint_doublet_fit_recovers_the_ka1_centres():
    x, y = pattern([(30.0, 0.12, 300.0), (30.5, 0.12, 120.0)], seed=5, x0=29.0, x1=31.8)
    seeds = [{"center": 30.02, "fwhm": 0.15, "height": 250.0},
             {"center": 30.52, "fwhm": 0.15, "height": 100.0}]
    plain = fit_multi_peak(x, y, seeds, model="Pseudo-Voigt", bg_degree=1, polish=True)
    both = fit_multi_peak(x, y, seeds, model="Pseudo-Voigt", bg_degree=1, polish=True, ka2=CU)
    for got, want in zip(both["peaks"], (30.0, 30.5), strict=True):
        assert got["center"] == pytest.approx(want, abs=0.01)
    assert both["rmse"] < plain["rmse"]
