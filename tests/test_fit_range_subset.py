"""A Curve Fit range narrows what the server fits (owner decision, 2026-11-29).

Its N, degrees of freedom, R-squared and residuals are over the SUBSET only. The frontend sends
the subset's points (the rows of a dragged / typed X range or row range); this pins what the
fitters report for them against numpy and scipy computed on the same subset, for a library model
and for an own equation.
"""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit

from _per_test_rng import per_test_rng
from quantized.app import app

client = TestClient(app)

_RNG = per_test_rng(20261129)
X = np.linspace(0.0, 10.0, 41)
# A line with a kink at 8: the whole data and the subset 1..7 fit differently.
Y = 2.0 + 1.5 * X + np.where(X > 8.0, 6.0 * (X - 8.0), 0.0) + _RNG.normal(0.0, 0.05, X.size)
LO, HI = 1.0, 7.0
IN = (X >= LO) & (X <= HI)  # both ends included, as the fit range is


def _check(fit: dict, params: np.ndarray, x: np.ndarray, y: np.ndarray, n_free: int) -> None:
    resid = y - (params[0] + params[1] * x)
    ss_res = float(np.sum(resid**2))
    ss_tot = float(np.sum((y - y.mean()) ** 2))
    assert fit["nPoints"] == x.size
    assert fit["nFree"] == n_free
    assert x.size - fit["nFree"] == x.size - n_free  # degrees of freedom of the subset
    assert fit["R2"] == pytest.approx(1.0 - ss_res / ss_tot, rel=1e-9)
    assert fit["residuals"] == pytest.approx(resid.tolist(), abs=1e-6)


def test_library_model_fit_over_a_range_equals_scipy_on_the_same_points() -> None:
    x, y = X[IN], Y[IN]
    body = {"model": "Linear", "x": x.tolist(), "y": y.tolist()}
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 200
    fit = resp.json()
    scipy_params, _ = curve_fit(lambda t, m, b: m * t + b, x, y)
    assert fit["params"] == pytest.approx(scipy_params.tolist(), rel=1e-7)
    _check(fit, np.array([scipy_params[1], scipy_params[0]]), x, y, 2)
    all_rows = {"model": "Linear", "x": X.tolist(), "y": Y.tolist()}
    whole = client.post("/api/fitting/fit", json=all_rows).json()
    assert whole["nPoints"] == X.size
    assert whole["params"] != pytest.approx(fit["params"], rel=1e-3)


def test_own_equation_fit_over_a_range_equals_scipy_on_the_same_points() -> None:
    x, y = X[IN], Y[IN]
    body = {"equation": "a*x + b", "x": x.tolist(), "y": y.tolist()}
    resp = client.post("/api/fitting/equation/fit", json=body)
    assert resp.status_code == 200
    fit = resp.json()
    scipy_params, _ = curve_fit(lambda t, a, b: a * t + b, x, y)
    assert fit["params"] == pytest.approx(scipy_params.tolist(), rel=1e-7)
    _check(fit, np.array([scipy_params[1], scipy_params[0]]), x, y, 2)


def test_a_row_range_with_an_excluded_row_inside_is_the_same_as_its_points() -> None:
    rows = np.arange(X.size)
    # Rows 10..30 (1-based) minus an excluded row 16.
    kept = (rows >= 9) & (rows <= 29) & (rows != 15)
    x, y = X[kept], Y[kept]
    body = {"model": "Linear", "x": x.tolist(), "y": y.tolist()}
    fit = client.post("/api/fitting/fit", json=body).json()
    scipy_params, _ = curve_fit(lambda t, m, b: m * t + b, x, y)
    assert fit["nPoints"] == 20
    assert fit["params"] == pytest.approx(scipy_params.tolist(), rel=1e-7)
