"""Bounded single-peak fit (``bounded=True``): the "Fit each" path.

A peak's fit must stay inside its own window. The unbounded MATLAB-parity
simplex walks onto a neighbour's maximum or widens to swallow a pair; the
bounded one cannot, and it reports whether it converged / sat on an edge.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_fit import MODELS, fit_single_peak

X = np.linspace(0.0, 40.0, 2001)


def _lor(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return h / (1.0 + 4.0 * ((x - c) / w) ** 2)


def _gau(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return h * np.exp(-4.0 * np.log(2.0) * ((x - c) / w) ** 2)


def _two(shape, c2: float, h2: float = 40.0, noise: float = 0.0):
    rng = np.random.default_rng(7)
    y = shape(X, 100.0, 20.0, 0.5) + shape(X, h2, c2, 0.4) + 5.0
    return y + noise * rng.standard_normal(X.size)


@pytest.mark.parametrize("shape,model", [(_lor, "Lorentzian"), (_gau, "Gaussian")])
@pytest.mark.parametrize("sep", [0.7, 1.5, 6.0])
def test_two_peaks_each_fit_stays_on_its_own_peak(shape, model, sep):
    y = _two(shape, 20.0 + sep, noise=0.3)
    mid = 20.0 + sep / 2.0
    kw = {"model": model, "bounded": True}
    a = fit_single_peak(X, y, 20.0 - 1.5, mid, seed_center=20.0, seed_fwhm=0.5, **kw)
    b = fit_single_peak(X, y, mid, 20.0 + sep + 1.5, seed_center=20.0 + sep, seed_fwhm=0.4, **kw)
    assert a["success"] and b["success"]
    assert 20.0 - 1.5 <= a["center"] <= mid <= b["center"] <= 20.0 + sep + 1.5
    if sep >= 6.0:  # well separated: the answer is the truth
        assert a["center"] == pytest.approx(20.0, abs=0.01)
        assert b["center"] == pytest.approx(20.0 + sep, abs=0.02)
        assert a["fwhm"] == pytest.approx(0.5, rel=0.05)
        assert b["fwhm"] == pytest.approx(0.4, rel=0.08)
        assert a["converged"] and b["converged"]


def test_bounded_matches_unbounded_when_the_peak_is_isolated():
    y = _lor(X, 100.0, 20.0, 0.5) + 5.0
    kw = dict(seed_center=20.0, seed_fwhm=0.5, model="Lorentzian")
    free = fit_single_peak(X, y, 18.5, 21.5, **kw)
    box = fit_single_peak(X, y, 18.5, 21.5, bounded=True, **kw)
    for k in ("center", "fwhm", "height", "bg"):
        assert box[k] == pytest.approx(free[k], rel=1e-5, abs=1e-6)
    assert box["converged"] and not box["center_at_bound"]


def test_centre_cannot_leave_the_window_and_is_reported_on_the_edge():
    # The only maximum lies right of the window: unbounded drifts out, bounded sits on the edge.
    y = _lor(X, 100.0, 21.0, 0.5) + 5.0
    kw = dict(seed_center=19.5, seed_fwhm=0.5, model="Lorentzian")
    free = fit_single_peak(X, y, 18.5, 20.0, **kw)
    box = fit_single_peak(X, y, 18.5, 20.0, bounded=True, **kw)
    assert free["success"] is False and free["reason"] == "center-drift"
    assert box["success"] and box["center_at_bound"]
    assert box["center"] == pytest.approx(20.0, abs=1e-3)


@pytest.mark.parametrize("model", MODELS)
def test_every_model_runs_bounded(model):
    y = _lor(X, 100.0, 20.0, 0.5) + 5.0
    r = fit_single_peak(X, y, 18.5, 21.5, seed_center=20.0, seed_fwhm=0.5, model=model,
                        bounded=True)
    assert r["success"], r["reason"]
    assert r["center"] == pytest.approx(20.0, abs=0.02)
    assert "converged" in r and "center_at_bound" in r


def test_default_is_unbounded_and_failures_carry_the_new_keys():
    r = fit_single_peak(X[:3], X[:3], 0.0, 1.0, seed_center=0.5)
    assert r["success"] is False and r["converged"] is False and r["center_at_bound"] is False


_WIDE_X = np.linspace(0.0, 100.0, 4001)


def _wide_lor(c: float, w: float, h: float) -> np.ndarray:
    return h / (1.0 + 4.0 * ((_WIDE_X - c) / w) ** 2)


def _wide_gau(c: float, w: float, h: float) -> np.ndarray:
    return h * np.exp(-4.0 * np.log(2.0) * ((_WIDE_X - c) / w) ** 2)


# (data, half window, the window integral of the fitted profile)
_HEAVY_TAILED = {
    "peak on a broad hump": (
        lambda: _wide_lor(50, 0.6, 100) + _wide_gau(50, 8, 60), 3, 180.09),
    "the same, wider window": (
        lambda: _wide_lor(50, 0.6, 100) + _wide_gau(50, 8, 60), 6, 359.89),
    "overlapping neighbour": (
        lambda: _wide_lor(50, 0.8, 100) + _wide_lor(51.5, 2.5, 60) + 5, 3, 244.33),
    "sloped background (m = 0.5: inf)": (
        lambda: _wide_gau(50, 1, 100) + 3 * _WIDE_X, 6, 172.15),
    "heavy tails": (lambda: 100 / (1 + np.abs(_WIDE_X - 50) / 0.5) + 5, 3, 148.24),
}


@pytest.mark.parametrize("name", _HEAVY_TAILED)
def test_split_pearson_area_stays_finite_when_the_exponent_parks_on_its_bound(name: str) -> None:
    """The whole-line area read 1e14 to 1e16, or inf, with success: True."""
    y, half, windowed = _HEAVY_TAILED[name]
    r = fit_single_peak(_WIDE_X, y(), 50 - half, 50 + half, seed_center=50,
                        model="Split Pearson VII", bounded=True)
    assert r["success"] and r["area_windowed"] is True
    assert min(r["params"][4:6]) < 0.55
    assert r["area"] == pytest.approx(windowed, rel=1e-3)


@pytest.mark.parametrize("half", [1, 3, 6])
def test_split_pearson_area_of_a_lorentzian_is_the_whole_line(half: int) -> None:
    r = fit_single_peak(_WIDE_X, _wide_lor(50, 1, 100), 50 - half, 50 + half, seed_center=50,
                        model="Split Pearson VII", bounded=True)
    assert r["area_windowed"] is False
    assert r["area"] == pytest.approx(np.pi / 2 * 100, rel=1e-6)
