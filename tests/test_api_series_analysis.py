"""Routes for analyses over a measured series."""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())


def _series(center: float) -> dict[str, list[float]]:
    x = np.linspace(40.0, 50.0, 200)
    y = 100.0 * np.exp(-((x - center) ** 2) / (2 * 0.4**2)) + 2.0
    return {"x": x.tolist(), "y": y.tolist()}


def test_track_follows_the_peak_and_nulls_a_missed_scan() -> None:
    flat = {"x": np.linspace(40, 50, 200).tolist(), "y": [1.0] * 200}
    body = {"series": [_series(45.0), _series(45.6), flat], "seed_position": 45.0, "window": 1.5,
            "baseline": "linear"}
    res = client.post("/api/peaks/track", json=body)
    assert res.status_code == 200
    out = res.json()
    assert out["found"] == [True, True, False]
    assert abs(out["center"][1] - 45.6) < 0.02
    assert out["center"][2] is None
    assert out["reason"][2]


def test_track_refuses_bad_input() -> None:
    bad = {"series": [{"x": [1, 2], "y": [1]}], "seed_position": 1}
    res = client.post("/api/peaks/track", json=bad)
    assert res.status_code == 422
    assert "same length" in res.text
    empty = {"series": [], "seed_position": 1}
    assert client.post("/api/peaks/track", json=empty).status_code == 422
