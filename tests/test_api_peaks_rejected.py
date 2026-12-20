"""``/api/peaks/find`` says why a clear band was not listed, instead of a bare empty list."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def _broad_band() -> tuple[list[float], list[float]]:
    x = np.linspace(0.0, 400.0, 2000)
    y = 5.0 * np.exp(-((x - 200.0) ** 2) / (2 * 12.0**2)) + 0.01 * np.random.default_rng(3).normal(
        size=x.size)
    return list(x), list(y)


def test_a_band_wider_than_the_limit_is_reported_with_its_reason() -> None:
    x, y = _broad_band()  # FWHM 28 x-units
    out = client.post("/api/peaks/find", json={"x": x, "y": y, "max_width_deg": 10}).json()
    assert out["peaks"] == []
    (r,) = out["rejected"]
    assert abs(r["center"] - 200.0) < 2.0
    assert r["kind"] == "dropped" and r["height"] > 4.0
    assert "width" in r["reason"] and "allowed" in r["reason"]


def test_the_automatic_width_lists_it_and_reports_nothing() -> None:
    x, y = _broad_band()
    out = client.post("/api/peaks/find", json={"x": x, "y": y}).json()
    assert len(out["peaks"]) == 1
    assert "rejected" not in out


def test_a_dip_is_reported_with_a_negative_height() -> None:
    x, y = _broad_band()
    out = client.post("/api/peaks/find", json={
        "x": x, "y": [100.0 - v for v in y], "max_width_deg": 10, "direction": "down",
    }).json()
    assert out["peaks"] == []
    assert out["rejected"][0]["height"] < -4.0
