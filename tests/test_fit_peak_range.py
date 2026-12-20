"""A peak fit whose peak is not in the data is flagged, not reported as converged."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_peak_range import flag_peak_off_range

client = TestClient(app)


def _fit(model: str, x: list[float], y: list[float]) -> dict:
    r = client.post("/api/fitting/fit", json={"model": model, "x": x, "y": y})
    assert r.status_code == 200, r.text
    return r.json()


def test_gaussian_on_a_straight_line_is_flagged() -> None:
    rng = np.random.default_rng(3)
    x = np.linspace(0, 10, 101)
    y = 3 + 2 * x + rng.normal(0, 0.1, x.size)
    out = _fit("Gaussian", x.tolist(), y.tolist())
    assert out["exitFlag"] == 0
    assert any("outside the fitted x range" in w or "wider than" in w for w in out["warnings"])
    assert len(out["params"]) == 3  # the numbers are kept


def test_a_real_peak_is_not_flagged() -> None:
    rng = np.random.default_rng(1)
    x = np.linspace(0, 10, 101)
    y = 40 * np.exp(-0.5 * ((x - 5) / 0.8) ** 2) + rng.normal(0, 0.5, x.size)
    out = _fit("Gaussian", x.tolist(), y.tolist())
    assert out["exitFlag"] != 0
    assert not out["warnings"]


def test_models_without_a_single_known_centre_are_left_alone() -> None:
    res = {"params": [1.0, 2.0], "exitFlag": 1, "warnings": []}
    assert flag_peak_off_range("no such model", res, [0.0, 1.0]) is res
    assert res["exitFlag"] == 1


def test_width_wider_than_range_is_named() -> None:
    res = {"params": [1.0, 5.0, 40.0], "exitFlag": 1, "warnings": []}
    out = flag_peak_off_range("Gaussian", res, np.linspace(0, 10, 11))
    assert out["exitFlag"] == 0 and "wider than the fitted x range" in out["warnings"][0]
