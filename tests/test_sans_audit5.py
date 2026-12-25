"""SANS model-fit defects checked against curves of known parameters and scipy."""

from __future__ import annotations

import numpy as np
import pytest
from scipy.optimize import least_squares

from quantized.calc.sans_fit_check import curve_describes_data
from quantized.calc.sans_form_factors import sphere_intensity
from quantized.calc.sans_model_fit import fit_sans_model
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


def test_one_missed_minimum_does_not_hide_a_good_fit() -> None:
    y = np.r_[np.linspace(100.0, 1.0, 199), -0.01]
    curve = y.copy()
    curve[120] = y[120] / 10.0
    di = np.full(y.size, 0.01)
    assert curve_describes_data(curve, y, di=di)
    curve[100:140] = y[100:140] / 10.0
    assert not curve_describes_data(curve, y, di=di)
