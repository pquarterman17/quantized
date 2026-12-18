"""A fit weighted by a bound Y uncertainty (the Curve fit default) against scipy.

The app sends the bound column as ``dy`` and, with its default "Scale errors with
sqrt(reduced chi^2)" on, reports parameter errors the way
``curve_fit(..., sigma=dy, absolute_sigma=False)`` does; with scaling off they are
``absolute_sigma=True``.
"""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit

from quantized.app import app

client = TestClient(app)


def _data() -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    rng = np.random.default_rng(7)
    x = np.linspace(0, 10, 40)
    err = 0.2 + 0.1 * x
    y = 2.0 * x + 1.0 + rng.normal(0, err)
    return x, y, err


def _line(x: np.ndarray, m: float, b: float) -> np.ndarray:
    return m * x + b


def _fit(extra: dict[str, object]) -> dict[str, object]:
    x, y, err = _data()
    body = {"model": "Linear", "x": x.tolist(), "y": y.tolist(), "dy": err.tolist(), **extra}
    out = client.post("/api/fitting/fit", json=body)
    assert out.status_code == 200
    return out.json()  # type: ignore[no-any-return]


def test_weighted_fit_matches_scipy_with_scaled_errors() -> None:
    x, y, err = _data()
    popt, pcov = curve_fit(_line, x, y, sigma=err, absolute_sigma=False)
    out = _fit({})
    np.testing.assert_allclose(out["params"], popt, rtol=1e-6)
    np.testing.assert_allclose(out["errors"], np.sqrt(np.diag(pcov)), rtol=1e-6)


def test_weighted_fit_matches_scipy_with_absolute_errors() -> None:
    x, y, err = _data()
    popt, pcov = curve_fit(_line, x, y, sigma=err, absolute_sigma=True)
    out = _fit({"scale_errors": False})
    np.testing.assert_allclose(out["params"], popt, rtol=1e-6)
    np.testing.assert_allclose(out["errors"], np.sqrt(np.diag(pcov)), rtol=1e-6)
