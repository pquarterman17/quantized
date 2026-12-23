"""Combine scans: synthetic Poisson data from a known curve, overlap scaling,
pooling, background and footprint against independent calculations."""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.combine_scans import Options, ScanInput, combine, combine_by_curve
from quantized.calc.footprint_beam import beam_fraction, incidence_angle_deg

I0, BG = 3000.0, 0.5
BEAM, LEN = 0.1, 10.0


def truth(th: np.ndarray) -> np.ndarray:
    """Reflectivity-like curve, 4 decades."""
    return np.where(th < 0.3, 1.0, (th / 0.3) ** -4.0)


def _frac(th: np.ndarray) -> np.ndarray:
    return np.minimum(1.0, LEN * np.sin(np.radians(th)) / BEAM)


def _scan(rng, name, lo, hi, step, t, with_fp=True, bg=BG):
    th = np.arange(lo, hi + 1e-9, step)
    lam = t * (I0 * truth(th) * (_frac(th) if with_fp else 1.0) + bg)
    return ScanInput(name, th, rng.poisson(lam).astype(float), exposure=t)


def _bg(rng, name, lo, hi, t):
    th = np.arange(lo, hi + 1e-9, 0.05)
    return ScanInput(
        "bg_" + name, th, rng.poisson(np.full(th.size, BG * t)).astype(float), exposure=t
    )


def _run(seed, overlap="join"):
    rng = np.random.default_rng(seed)
    scans = [
        _scan(rng, "low", 0.05, 0.6, 0.01, 1.0),
        _scan(rng, "mid", 0.4, 1.4, 0.01, 5.0),
        _scan(rng, "high", 1.2, 2.5, 0.01, 20.0),
    ]
    bgs = [_bg(rng, "all", 0.0, 2.6, 300.0)]
    opt = Options(footprint=True, beam_width=BEAM, sample_length=LEN, overlap=overlap)
    return combine(scans, bgs, opt)


def test_joined_curve_agrees_with_truth_over_seeds():
    chi, fs = [], []
    for seed in range(40):
        r = _run(seed)
        x, y, e = np.array(r["x"]), np.array(r["y"]), np.array(r["err"])
        chi.append(np.mean(((y - I0 * truth(x)) / e) ** 2))
        fs += [(s["scale"] - 1.0) / max(s["scaleErr"], 1e-12) for s in r["scans"][1:]]
    assert 0.9 < float(np.mean(chi)) < 1.2
    assert float(np.sqrt(np.mean(np.square(fs)))) < 1.6  # scale within ~its error
    assert r["notes"] == [] or all("negative" in n for n in r["notes"])


def test_few_count_points_are_not_biased():
    ratio = []
    for seed in range(8):
        r = _run(seed)
        x, y = np.array(r["x"]), np.array(r["y"])
        hi = x > 2.0  # ~10 counts per point, background as large as the signal
        assert hi.sum() > 20
        ratio.append(np.mean(y[hi]) / np.mean(I0 * truth(x[hi])))
    assert abs(np.mean(ratio) - 1.0) < 0.1


def test_pooling_beats_inverse_variance_for_few_counts():
    n, lam = 20000, 2.0
    rng = np.random.default_rng(1)
    x = np.arange(n, dtype=float)
    a, b = rng.poisson(lam, n).astype(float), rng.poisson(lam, n).astype(float)
    sa, sb = (
        ScanInput("a", x, a, exposure=1.0, scale=1.0),
        ScanInput("b", x, b, exposure=1.0, scale=1.0),
    )
    r = combine([sa, sb], [], Options())
    pooled = float(np.mean(r["y"]))
    iv = []
    for u, v in zip(a, b, strict=True):
        wu, wv = 1 / max(u, 1), 1 / max(v, 1)
        iv.append((wu * u + wv * v) / (wu + wv))
    assert abs(pooled - lam) < 0.03  # unbiased
    assert float(np.mean(iv)) < lam - 0.15  # 1/sigma^2 from own counts is low
    assert set(r["nPooled"]) == {2.0}


def test_overlap_scale_exact_and_error():
    x = np.arange(1.0, 20.0)
    a = ScanInput("a", x, 1e4 * np.exp(-x / 6), exposure=1.0)
    b = ScanInput("b", x + 8.0, 2 * 1e4 * np.exp(-(x + 8) / 6), exposure=1.0)
    r = combine([a, b], [], Options(overlap="first"))
    f = r["scans"][1]
    assert f["scale"] == pytest.approx(0.5, rel=1e-9) and f["scaleErr"] > 0
    assert r["seams"][0]["nPairs"] >= 3


def test_no_overlap_keeps_scale_one_and_says_so():
    a = ScanInput("a", np.arange(0.0, 5), np.full(5, 100.0), exposure=1.0)
    b = ScanInput("b", np.arange(10.0, 15), np.full(5, 300.0), exposure=1.0)
    r = combine([a, b], [], Options())
    assert r["scans"][1]["scale"] == 1.0 and any("scale left at 1" in n for n in r["notes"])


def test_zero_counts_never_zero_error():
    s = ScanInput("a", np.array([1.0, 2.0]), np.array([0.0, 4.0]), exposure=2.0)
    r = combine([s], [], Options())
    assert r["err"][0] == pytest.approx(1.0 / 2.0) and r["err"][1] == pytest.approx(2.0 / 2.0)


def test_rate_input_and_measured_error_and_attenuation():
    rate = ScanInput("a", np.array([1.0]), np.array([10.0]), y_unit="rate", exposure=4.0)
    assert combine([rate], [], Options())["err"][0] == pytest.approx(math.sqrt(40.0) / 4.0)
    meas = ScanInput("a", np.array([1.0]), np.array([10.0]), exposure=4.0, err=np.array([0.7]))
    assert combine([meas], [], Options())["err"][0] == pytest.approx(0.7 / 4.0)
    att = ScanInput("a", np.array([1.0]), np.array([100.0]), exposure=1.0, attenuation=10.0)
    # 10 detected counts, each worth 10: sigma = 10 * sqrt(10)
    assert combine([att], [], Options())["err"][0] == pytest.approx(10 * math.sqrt(10))


def test_single_scan_plus_background_and_outside_range():
    x = np.arange(0.0, 10.0)
    s = ScanInput("s", x, np.full(10, 50.0), exposure=1.0)
    bg = ScanInput("bg", np.arange(0.0, 6.0), np.full(6, 20.0), exposure=2.0)
    r = combine([s], [bg], Options())
    assert len(r["x"]) == 6 and r["nOutsideBackground"] == 4
    assert r["y"][0] == pytest.approx(50.0 - 10.0)
    assert r["err"][0] == pytest.approx(math.sqrt(50 + 20 / 4))
    held = combine([s], [bg], Options(outside_bg="hold"))
    assert len(held["x"]) == 10 and held["nOutsideBackground"] == 0


def test_negative_kept_and_counted():
    s = ScanInput("s", np.arange(3.0), np.array([5.0, 5.0, 5.0]), exposure=1.0)
    bg = ScanInput("bg", np.arange(3.0), np.array([9.0, 9.0, 9.0]), exposure=1.0)
    r = combine([s], [bg], Options())
    assert r["nNegative"] == 3 and all(v < 0 for v in r["y"])


def test_refusals():
    a = ScanInput("a", np.arange(3.0), np.ones(3), exposure=1.0)
    with pytest.raises(ValueError, match="count time"):
        combine([ScanInput("n", np.arange(3.0), np.ones(3))], [], Options())
    with pytest.raises(ValueError, match="x in"):
        combine(
            [a, ScanInput("b", np.arange(3.0), np.ones(3), exposure=1.0, x_unit="1/A")],
            [],
            Options(),
        )
    done = ScanInput("d", np.arange(1.0, 4.0), np.ones(3), exposure=1.0, footprint_done=True)
    with pytest.raises(ValueError, match="already corrected"):
        combine([done], [], Options(footprint=True, beam_width=0.1, sample_length=10))


def test_curves_are_joined_separately():
    x = np.arange(1.0, 6.0)
    pp = ScanInput("pp", x, np.full(5, 100.0), exposure=1.0, curve="++")
    mm = ScanInput("mm", x, np.full(5, 400.0), exposure=1.0, curve="--")
    r = combine_by_curve([pp, mm], [], Options())
    assert r["++"]["y"][0] == 100.0 and r["--"]["y"][0] == 400.0


def test_gaussian_footprint_against_numeric_integral():
    th = np.array([0.02, 0.05, 0.1, 0.3, 1.0])
    f = beam_fraction(th, beam_width=0.2, sample_length=10.0, profile="gaussian")
    sigma = 0.2 / 2.354820045
    for t, got in zip(th, f, strict=True):
        half = 10.0 * math.sin(math.radians(t)) / 2
        u = np.linspace(-half, half, 200001)
        pdf = np.exp(-(u**2) / (2 * sigma**2)) / (sigma * math.sqrt(2 * math.pi))
        assert got == pytest.approx(np.trapezoid(pdf, u), rel=1e-6)
    top = beam_fraction([0.02, 2.0], beam_width=0.2, sample_length=10.0)
    assert top[0] == pytest.approx(10 * math.sin(math.radians(0.02)) / 0.2) and top[1] == 1.0


def test_q_and_two_theta_angles():
    q = 4 * math.pi * math.sin(math.radians(0.5)) / 1.5406
    assert incidence_angle_deg([q], "q", 1.5406)[0] == pytest.approx(0.5)
    assert incidence_angle_deg([1.0], "two_theta")[0] == 0.5
    with pytest.raises(ValueError):
        incidence_angle_deg([q], "q")


def test_plateau_normalisation_reports_range():
    x = np.arange(0.05, 2.0, 0.05)
    y = 1e5 * np.where(x < 0.5, 1.0, (x / 0.5) ** -4)
    r = combine([ScanInput("a", x, y, exposure=1.0)], [], Options(normalize=True))
    assert r["plateau"]["n"] >= 3 and r["y"][0] == pytest.approx(1.0, rel=1e-6)


def test_route_round_trip_and_422():
    from fastapi.testclient import TestClient

    from quantized.app import create_app

    c = TestClient(create_app())
    body = {
        "scans": [{"name": "a", "x": [1, 2, 3], "y": [100, 90, 80], "exposure": 2}],
        "backgrounds": [{"name": "bg", "x": [0, 4], "y": [10, 10], "exposure": 2}],
        "options": {"bgFactor": 1.0},
    }
    r = c.post("/api/combine-scans/combine", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["curves"][""]["y"][0] == pytest.approx(50.0 - 5.0)
    body["scans"][0].pop("exposure")
    r = c.post("/api/combine-scans/combine", json=body)
    assert r.status_code == 422 and "count time" in r.json()["detail"]
