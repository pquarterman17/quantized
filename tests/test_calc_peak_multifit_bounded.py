"""The joint ("Fit all together") peak fit keeps every peak in its own window, like "Fit each".

On YIG_Py_S3.raw (7 peaks over five decades) the unbounded fit sent peaks to 10.9, 0
and 54 degrees with heights near 1e-29 and the panel still said "converged".  The fit
now bounds each centre to the +-3 FWHM window ``peak_windows.fit_windows`` gives it
(the rule ``lib/peakFitReview.ts::fitWindows`` mirrors), starts from the detected
heights and names the parameters that ended on a bound.
"""

from __future__ import annotations

import math
import time

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import least_squares

from quantized.app import app
from quantized.calc.peak_ka2 import Ka2Spec
from quantized.calc.peak_multifit import _build_composite_model, _composite_eval, fit_multi_peak
from quantized.calc.peak_multifit_polish import counts_sigma, free_bounds
from quantized.calc.peak_windows import fit_windows
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.io.registry import import_auto

client = TestClient(app)


def test_windows_follow_the_fit_each_rule() -> None:
    # +-3 FWHM, cut at the midpoint to the nearest neighbouring centre, input order kept;
    # the same vector is asserted by lib/peakFitReview.test.ts for the TypeScript copy.
    lo, hi = fit_windows([10.0, 4.0, 11.0], [0.5, 1.0, float("nan")])
    assert lo == pytest.approx([8.5, 1.0, 10.5])
    assert hi == pytest.approx([10.5, 7.0, 14.0])


def _lor(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return np.asarray(h / (1.0 + 4.0 * ((x - c) / w) ** 2))


def _five_decades() -> tuple[np.ndarray, np.ndarray, list[dict[str, float]]]:
    rng = np.random.default_rng(5)
    x = np.linspace(20.0, 80.0, 6000)
    truth = [(60.0, 28.0, 0.30), (400.0, 33.0, 0.30), (50.0, 40.0, 0.30), (1.0e6, 69.0, 0.08)]
    clean = 30.0 + sum(_lor(x, h, c, w) for h, c, w in truth)
    y = rng.poisson(clean).astype(float)
    seeds = [{"center": c + 0.02, "fwhm": w * 1.1, "height": h * 0.9} for h, c, w in truth]
    return x, y, seeds


def test_a_joint_fit_over_five_decades_keeps_every_peak_in_its_window() -> None:
    x, y, seeds = _five_decades()
    lo, hi = fit_windows([s["center"] for s in seeds], [s["fwhm"] for s in seeds])
    for sigma in (None, counts_sigma(y)):
        r = fit_multi_peak(x, y, seeds, polish=True, sigma=sigma)
        for k, p in enumerate(r["peaks"]):
            assert lo[k] - 1e-9 <= p["center"] <= hi[k] + 1e-9
            assert p["height"] > 0.1 * seeds[k]["height"]  # nothing collapsed to ~0
            assert p["fwhm"] > 0.0 and p["fwhm"] <= 6.0 * seeds[k]["fwhm"] + 1e-9
            assert p["atBound"] == []


def test_counts_weighting_recovers_the_weak_peaks_and_is_chi_squared_one() -> None:
    x, y, seeds = _five_decades()
    weighted = fit_multi_peak(x, y, seeds, polish=True, sigma=counts_sigma(y))
    true_h = [60.0, 400.0, 50.0]
    err = lambda r: max(abs(r["peaks"][i]["height"] - true_h[i]) / true_h[i] for i in range(3))  # noqa: E731
    assert err(weighted) < 0.2
    assert weighted["chi2Red"] == pytest.approx(1.0, abs=0.2)  # Poisson data, true weights


def test_a_vanished_peak_is_named() -> None:
    x = np.linspace(0.0, 20.0, 800)
    y = 5.0 + _lor(x, 100.0, 7.0, 1.0)
    y = y + np.random.default_rng(2).normal(0.0, 0.2, x.size)
    seeds = [{"center": 7.0, "fwhm": 1.0, "height": 95.0},
             {"center": 14.0, "fwhm": 1.0, "height": 30.0}]
    r = fit_multi_peak(x, y, seeds, polish=True)
    assert r["peaks"][0]["atBound"] == []
    assert r["peaks"][1]["atBound"]  # no peak at 14: the fit drove a parameter onto its bound


def test_the_parity_path_is_unchanged_by_the_bounds() -> None:
    x, y, seeds = _five_decades()
    r = fit_multi_peak(x, y, seeds)  # polish=False: MATLAB's onFitSimultaneous
    assert r["solver"] == "nelder-mead" and "atBound" not in r["peaks"][0]


def test_weighting_through_the_route() -> None:
    x, y, seeds = _five_decades()
    body = {"x": x.tolist(), "y": y.tolist(), "peaks": seeds, "weighting": "counts",
            "count_scale": 1.0}
    out = client.post("/api/peaks/fit-multi", json=body).json()
    assert out["weighting"] == {"kind": "counts", "scaleKnown": True} and out["chi2Red"] > 0
    body.pop("count_scale")
    assert client.post("/api/peaks/fit-multi", json=body).json()["weighting"]["scaleKnown"] is False
    plain = client.post("/api/peaks/fit-multi", json={**body, "weighting": "none"}).json()
    assert plain["weighting"]["kind"] == "none" and "chi2Red" not in plain
    bad = client.post("/api/peaks/fit-multi", json={**body, "count_scale": -1.0})
    assert bad.status_code == 422


def test_counts_sigma_is_poisson_with_a_floor() -> None:
    assert counts_sigma([100.0, 0.0], 1.0) == pytest.approx([10.0, 1.0])
    assert counts_sigma([100.0], 4.0) == pytest.approx([math.sqrt(400.0) / 4.0])  # cps over 4 s
    assert counts_sigma([100.0]) == pytest.approx([10.0])


pytestmark_real = pytest.mark.realdata


def _scan(corpus_dir, rel, deg):
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not in the corpus")
    d = import_auto(path)
    x = np.asarray(d.time, float)
    y = np.asarray(d.values, float)
    y = y[:, 0] if y.ndim == 2 else y
    md = d.metadata
    has_ka2 = md.get("alpha2") and md.get("wavelength_a")
    spec = Ka2Spec.make(md["wavelength_a"], md["alpha2"], md["ka2_ratio"]) if has_ka2 else None
    peaks, _, _ = find_xrd_peaks(x, y, ka2=spec)
    seeds = [{"center": p["center"], "fwhm": p["fwhm"], "height": p["height"]} for p in peaks]
    return x, y, seeds, spec


@pytest.mark.realdata
def test_yig_film_scan_joint_fit_stays_attributable(corpus_dir) -> None:
    x, y, seeds, _ = _scan(corpus_dir, "rigaku/xrd/YIG_Py_S3.raw", 1)
    lo, hi = fit_windows([s["center"] for s in seeds], [s["fwhm"] for s in seeds])
    t0 = time.perf_counter()
    # ~1 s alone; a loaded machine must not turn the time limit into the result
    r = fit_multi_peak(x, y, seeds, polish=True, sigma=counts_sigma(y), deadline_s=60.0)
    assert time.perf_counter() - t0 < 30.0  # loose backstop
    assert r["converged"]
    for k, p in enumerate(r["peaks"]):
        assert lo[k] - 1e-9 <= p["center"] <= hi[k] + 1e-9  # not 10.9, 0 or 54 degrees
        # a peak the weighted fit cannot find is held at zero height and named, never silent
        assert p["height"] > 1e-3 * seeds[k]["height"] or "height" in p["atBound"]
    assert any(p["atBound"] for p in r["peaks"])  # the misfit peaks are named, not hidden


@pytest.mark.realdata
@pytest.mark.parametrize("rel,deg", [
    ("panalytical/xrd/La2NiO4_1.xrdml", 3), ("panalytical/xrd/nist_gonio_galipix3d.xrdml", 3),
    ("bruker/xrd/xylib_BT86.raw", 3), ("bruker/xrd/xylib_Cu3Au.raw", 1)])
def test_joint_fit_matches_scipy_inside_the_same_windows(corpus_dir, rel, deg) -> None:
    x, y, seeds, spec = _scan(corpus_dir, rel, deg)
    n = len(seeds)
    r = fit_multi_peak(x, y, seeds, bg_degree=deg, polish=True, ka2=spec)
    p0, npp, _, centres = _build_composite_model(x, y, seeds, "Lorentzian", deg, faithful=False)
    lo, hi = free_bounds(np.eye(p0.size), n, npp, x, centres, None,
                         np.array([s["fwhm"] for s in seeds]))
    ref = least_squares(
        lambda p: _composite_eval(p, x, n, npp, deg + 1, "Lorentzian", spec) - y,
        np.clip(p0, lo, hi), bounds=(lo, hi), x_scale="jac", max_nfev=400)

    def r2(f: np.ndarray) -> float:
        return float(1.0 - np.sum((y - f) ** 2) / np.sum((y - y.mean()) ** 2))

    ref_r2 = r2(_composite_eval(ref.x, x, n, npp, deg + 1, "Lorentzian", spec))
    assert r["R2"] >= ref_r2 - 2e-3
