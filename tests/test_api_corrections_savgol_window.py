"""A Savitzky-Golay window longer than the data is refused (bug hunt 26, B5)."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.signal import savgol_filter

from quantized.app import app

client = TestClient(app)


def _body(n: int, window: int) -> dict[str, Any]:
    x = np.arange(n, dtype=float)
    return {
        "dataset": {
            "time": x.tolist(),
            "values": (x**2).reshape(-1, 1).tolist(),
            "labels": ["y"],
            "units": [""],
            "metadata": {},
        },
        "params": {
            "smoothEnabled": True,
            "smoothMethod": "savitzky-golay",
            "smoothWindow": window,
            "smoothPolyOrder": 2,
        },
    }


@pytest.mark.parametrize("method", ["savitzky-golay", "savgol"])
def test_window_longer_than_data_is_422(method: str) -> None:
    body = _body(2, 5)  # half-width 5 = an 11-point window on 2 points
    body["params"]["smoothMethod"] = method
    resp = client.post("/api/corrections/apply", json=body)
    assert resp.status_code == 422
    assert "11 points" in resp.json()["detail"]
    assert "2 points" in resp.json()["detail"]


def test_window_equal_to_data_still_runs_and_matches_scipy() -> None:
    n, half = 9, 4  # full window 9 == n
    resp = client.post("/api/corrections/apply", json=_body(n, half))
    assert resp.status_code == 200
    got = np.array(resp.json()["values"])[:, 0]
    # A quadratic is reproduced exactly by a quadratic Savitzky-Golay fit.
    want = savgol_filter(np.arange(n, dtype=float) ** 2, 2 * half + 1, 2)
    np.testing.assert_allclose(got, want, atol=1e-9)
