"""SANS model-fit defects checked against curves of known parameters and scipy."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from scipy.optimize import least_squares

from quantized.calc.sans_fit_check import curve_describes_data
from quantized.calc.sans_form_factors import sphere_intensity
from quantized.calc.sans_model_fit import fit_sans_model, smeared_curve
from quantized.calc.sans_powerlaw import power_law_fit


def test_points_below_zero_are_fitted_when_errors_are_given() -> None:
    q = np.geomspace(0.008, 0.5, 150)
    i = sphere_intensity(q, 0.01, 40.0, 3.0) + np.random.default_rng(0).normal(0, 0.02, q.size)
    di = np.full(q.size, 0.02)
    assert (i <= 0).sum() > 20
    res = fit_sans_model("SANS sphere", q, i, di)

    def resid(p: np.ndarray) -> np.ndarray:
        return (sphere_intensity(q, p[0], p[1], 3.0, 0.0, p[2]) - i) / di

    ref = least_squares(resid, [0.01, 40.0, 0.0], x_scale=[0.01, 40.0, 0.01]).x
    got = np.asarray(res["params"])[[0, 1, 4]]
    assert len(res["used_indices"]) == q.size
    np.testing.assert_allclose(got[:2], ref[:2], rtol=1e-4)
    assert got[2] == pytest.approx(ref[2], abs=1e-5)


def test_points_below_zero_without_errors_are_counted() -> None:
    q = np.geomspace(0.008, 0.3, 60)
    i = sphere_intensity(q, 0.01, 40.0, 3.0)
    i[[50, 55]] = [-1e-3, 0.0]
    res = fit_sans_model("SANS sphere", q, i)
    assert len(res["used_indices"]) == 58
    assert any("2 points with I at or below zero" in w for w in res["warnings"])


@pytest.mark.parametrize("contrast", [0.5, 1.0])
def test_automatic_scale_follows_a_given_contrast(contrast: float) -> None:
    q = np.geomspace(0.003, 0.4, 120)
    i = sphere_intensity(q, 0.02, 100.0, contrast, 0.01)
    i = i * (1 + 0.02 * np.random.default_rng(1).standard_normal(q.size))
    res = fit_sans_model("SANS sphere", q, i, 0.02 * i, p0=[None, None, contrast, 0.01, None])
    assert res["params"][1] == pytest.approx(100.0, rel=0.01)
    assert res["params"][0] == pytest.approx(0.02, rel=0.02)


def test_a_fit_started_from_the_default_size_says_so() -> None:
    q = np.geomspace(0.003, 0.4, 120)
    i = sphere_intensity(q, 0.02, 400.0, 3.0, 0.01)
    i = i * (1 + 0.02 * np.random.default_rng(2).standard_normal(q.size))
    res = fit_sans_model("SANS sphere", q, i, 0.02 * i)
    assert any("start radius" in w.lower() for w in res["warnings"])
    given = fit_sans_model("SANS sphere", q, i, 0.02 * i, p0=[None, 390.0, None, 0.01, None])
    assert not any("start radius" in w.lower() for w in given["warnings"])
    assert given["params"][1] == pytest.approx(400.0, rel=0.01)


def test_a_correct_fit_of_subtracted_data_is_said_to_describe_them() -> None:
    q = np.geomspace(0.008, 0.5, 150)
    for seed in range(10):
        noise = np.random.default_rng(seed).normal(0, 0.02, q.size)
        i = sphere_intensity(q, 0.01, 100.0, 3.0, 0.0, 0.1) + noise
        res = fit_sans_model(
            "SANS sphere", q, i, np.full(q.size, 0.02), p0=[None, 95.0, 3.0, 0.1, None],
            fixed=[False, False, True, True, False],
        )
        assert res["params"][1] == pytest.approx(100.0, rel=0.05)
        assert res["describes_data"], (seed, res["params"])


def test_a_peak_the_model_misses_is_not_called_described() -> None:
    q = np.geomspace(0.008, 0.5, 150)
    noise = np.random.default_rng(0).normal(0, 0.02, q.size)
    peak = 15.0 * np.exp(-0.5 * ((q - 0.1) / 0.01) ** 2)
    i = sphere_intensity(q, 0.002, 40.0, 3.0) + peak + noise
    res = fit_sans_model("SANS sphere", q, i, np.full(q.size, 0.02))
    assert (i < 0).any()
    assert not res["describes_data"]


def test_a_power_law_on_subtracted_data_is_said_to_describe_them() -> None:
    q = np.geomspace(0.01, 0.4, 80)
    for seed in range(10):
        e = np.full(q.size, 0.02)
        i = 1e-6 * q**-3 + np.random.default_rng(seed).normal(0, 0.02, q.size)
        assert power_law_fit(q, i, e)["describes_data"], seed


def _one_size_fit(true: np.ndarray, seed: int, background: float) -> dict[str, Any]:
    q = np.geomspace(0.006, 0.4, 150)
    noise = np.random.default_rng(seed).normal(0, 0.02, q.size)
    return fit_sans_model("SANS sphere", q, true + background + noise, np.full(q.size, 0.02))


@pytest.mark.parametrize("radius", [100.0, 200.0])
@pytest.mark.parametrize("sample", ["10 % size spread", "8 % resolution"])
def test_a_one_size_fit_of_a_real_sample_is_drawn(sample: str, radius: float) -> None:
    """The default fit (one size, no resolution column) misses the filled-in minima but finds the
    radius: its curve is shown whether or not a background was subtracted."""
    q = np.geomspace(0.006, 0.4, 150)
    if sample.startswith("10"):
        true = sphere_intensity(q, 0.01, radius, 3.0, 0.1)
    else:
        true = smeared_curve("SANS sphere", q, [0.01, radius, 3.0, 0.0, 0.0], 0.08 * q)
    for seed in range(3):
        for background in (0.0, 0.2):
            res = _one_size_fit(true, seed, background)
            assert res["params"][1] == pytest.approx(radius, rel=0.05)
            assert res["describes_data"], (seed, background)


def test_a_curve_far_from_subtracted_data_is_not_called_described() -> None:
    y = np.r_[np.linspace(100.0, 1.0, 199), -0.01]
    di = np.full(y.size, 0.01)
    assert curve_describes_data(y, y, di=di)
    missed = y.copy()
    missed[120] /= 10.0  # one fringe minimum
    assert curve_describes_data(missed, y, di=di)
    assert not curve_describes_data(y / 10.0, y, di=di)
    assert not curve_describes_data(np.zeros(y.size), y, di=di)
    assert not curve_describes_data(np.where(y > 33.0, y / 10.0, y), y, di=di)  # the strongest
    assert not curve_describes_data(np.where(y < 5.0, -1.0, y), y, di=di)  # below every point
