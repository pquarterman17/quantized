"""Orthogonal distance (Deming) regression: golden parity vs MATLAB fitting.odrFit."""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.calc.fit_odr import odr_fit

_KEYS = ("slope", "intercept", "slopeErr", "interceptErr", "lambda", "rss", "rmse", "n")


@pytest.mark.golden
def test_odr_matches_matlab(load_golden: Callable[[str], dict[str, Any]]) -> None:
    g = load_golden("calc_odr.json")
    x = np.asarray(g["x"], dtype=float)
    y = np.asarray(g["y"], dtype=float)
    variants = [
        ("default", {}),
        ("lambda4", {"lambda_": 4.0}),
        ("fromErrors", {"x_error": g["xerr"], "y_error": g["yerr"]}),
    ]
    for key, kwargs in variants:
        r = odr_fit(x, y, **kwargs)
        ref = g[key]
        for k in _KEYS:
            assert_allclose(r[k], ref[k], rtol=1e-12, atol=1e-12, err_msg=f"{key}.{k}")


def test_odr_recovers_exact_line() -> None:
    # Noiseless y = 3x - 2: orthogonal fit recovers it exactly, zero residual.
    x = np.linspace(0.0, 5.0, 11)
    y = 3.0 * x - 2.0
    r = odr_fit(x, y)
    assert r["slope"] == pytest.approx(3.0, rel=1e-12)
    assert r["intercept"] == pytest.approx(-2.0, abs=1e-10)
    assert r["rss"] == pytest.approx(0.0, abs=1e-18)


def test_odr_lambda_from_errors_matches_explicit() -> None:
    rng = np.random.default_rng(0)
    x = np.linspace(0.0, 10.0, 30)
    y = 1.5 * x + 0.5 + 0.1 * rng.standard_normal(30)
    # x_error=1, y_error=2 → lambda = (2/1)^2 = 4
    from_err = odr_fit(x, y, x_error=np.ones(30), y_error=2.0 * np.ones(30))
    explicit = odr_fit(x, y, lambda_=4.0)
    assert from_err["lambda"] == pytest.approx(4.0)
    assert from_err["slope"] == pytest.approx(explicit["slope"], rel=1e-12)


def test_odr_high_lambda_approaches_ols() -> None:
    # λ→∞ recovers ordinary least squares (errors all in y).
    rng = np.random.default_rng(1)
    x = np.linspace(0.0, 10.0, 40)
    y = 2.0 * x + 1.0 + 0.3 * rng.standard_normal(40)
    ols_slope = float(np.polyfit(x, y, 1)[0])
    odr_slope = odr_fit(x, y, lambda_=1e8)["slope"]
    assert odr_slope == pytest.approx(ols_slope, rel=1e-4)


def test_odr_degenerate_no_correlation_returns_flat() -> None:
    # Symmetric data with zero covariance → slope 0 anchored at the mean.
    x = np.array([-2.0, -1.0, 0.0, 1.0, 2.0])
    y = np.array([1.0, 1.0, 1.0, 1.0, 1.0])
    r = odr_fit(x, y)
    assert r["slope"] == pytest.approx(0.0, abs=1e-12)
    assert r["intercept"] == pytest.approx(1.0, rel=1e-12)


def test_odr_too_few_points_raises() -> None:
    with pytest.raises(ValueError, match="at least 3"):
        odr_fit([0.0, 1.0], [0.0, 1.0])


def test_odr_size_mismatch_raises() -> None:
    with pytest.raises(ValueError, match="same length"):
        odr_fit([0.0, 1.0, 2.0], [0.0, 1.0])


def test_odr_nonpositive_lambda_raises() -> None:
    with pytest.raises(ValueError, match="lambda_ must be positive"):
        odr_fit([0.0, 1.0, 2.0], [0.0, 1.0, 2.0], lambda_=0.0)


@pytest.mark.parametrize("true_slope", [-50.0, -2.0, -0.01, 0.01, 0.5, 3.0, 50.0])
@pytest.mark.parametrize("lam", [0.25, 1.0, 4.0])
def test_odr_matches_scipy_odr_for_either_sign(true_slope: float, lam: float) -> None:
    # The sign of the slope must not change which Deming root is chosen.
    from scipy import odr

    rng = np.random.default_rng(7)
    x = np.linspace(-3.0, 3.0, 25) + 0.05 * rng.standard_normal(25)
    y = (
        true_slope * np.linspace(-3.0, 3.0, 25)
        + 1.0
        + 0.05 * abs(true_slope) * rng.standard_normal(25)
    )
    r = odr_fit(x, y, lambda_=lam)
    # scipy.odr weights are 1/sigma^2; lambda = var(y err)/var(x err).
    out = odr.ODR(
        odr.RealData(x, y, sx=1.0, sy=math.sqrt(lam)),
        odr.Model(lambda b, v: b[0] * v + b[1]),
        beta0=[float(np.polyfit(x, y, 1)[0]), 0.0],
    ).run()
    assert r["slope"] == pytest.approx(out.beta[0], rel=1e-5)
    assert r["intercept"] == pytest.approx(out.beta[1], rel=1e-3, abs=1e-4)


def test_odr_negating_y_negates_slope_and_intercept() -> None:
    rng = np.random.default_rng(3)
    x = np.linspace(0.0, 8.0, 30)
    y = 1.7 * x + 2.0 + 0.3 * rng.standard_normal(30)
    pos = odr_fit(x, y, lambda_=2.0)
    neg = odr_fit(x, -y, lambda_=2.0)
    assert neg["slope"] == pytest.approx(-pos["slope"], rel=1e-12)
    assert neg["intercept"] == pytest.approx(-pos["intercept"], rel=1e-12)
    assert neg["rss"] == pytest.approx(pos["rss"], rel=1e-12)


def test_odr_decreasing_exact_line() -> None:
    x = np.linspace(0.0, 5.0, 11)
    r = odr_fit(x, -2.0 * x + 1.0)
    assert r["slope"] == pytest.approx(-2.0, rel=1e-12)
    assert r["intercept"] == pytest.approx(1.0, abs=1e-10)


def test_odr_horizontal_and_vertical() -> None:
    x = np.array([1.0, 2.0, 3.0, 4.0])
    assert odr_fit(x, [5.0, 5.0, 5.0, 5.0])["slope"] == 0.0
    # Tiny negative correlation on a flat cloud stays near zero, no cancellation blow-up.
    y = 5.0 + 1e-9 * np.array([1.0, -1.0, 1.0, -2.0])
    assert abs(odr_fit(x, y)["slope"]) < 1e-8
    # Vertical data has no finite slope: fail closed rather than return a number.
    with pytest.raises(ValueError, match="undefined"):
        odr_fit([2.0, 2.0, 2.0, 2.0], [1.0, 2.0, 3.0, 4.0])


@pytest.mark.parametrize(
    ("x", "kwargs"),
    [
        ([1.0, 2.0, float("nan"), 4.0], {}),
        ([1.0, 2.0, 3.0, 4.0], {"lambda_": float("nan")}),
        ([1.0, 2.0, 3.0, 4.0], {"x_error": [1.0] * 4, "y_error": [0.0] * 4}),
        ([1.0, 2.0, 3.0, 4.0], {"x_error": [1.0] * 4, "y_error": [float("nan")] * 4}),
    ],
)
def test_odr_refuses_inputs_that_gave_nan_or_lambda_zero(x, kwargs) -> None:
    with pytest.raises(ValueError):
        odr_fit(x, [1.0, 2.0, 4.0, 3.0], **kwargs)
