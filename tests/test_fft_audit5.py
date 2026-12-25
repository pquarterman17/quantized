"""1-D spectrum defects checked against a sinusoid of known frequency and amplitude."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app

client = TestClient(create_app())


@pytest.mark.parametrize(
    "x",
    [
        np.sort(np.random.default_rng(1).uniform(0.0, 10.0, 400)),  # random sampling
        np.r_[np.arange(0.0, 4.0, 0.01), np.arange(8.0, 12.0, 0.01)],  # a gap
        np.sort(np.r_[np.linspace(0, 5, 301), np.linspace(0.003, 5.003, 301)]),  # a loop, sorted
    ],
)
def test_fft_route_refuses_uneven_x(x: np.ndarray) -> None:
    r = client.post("/api/spectral/fft", json={"x": x.tolist(), "y": np.sin(x).tolist()})
    assert r.status_code == 422
    assert "not uniform" in r.json()["detail"]


@pytest.mark.parametrize("flip", [False, True])
def test_fft_route_still_reads_an_even_axis(flip: bool) -> None:
    x = np.arange(512) * 0.01
    f0 = 16 / 5.12  # on a bin
    if flip:
        x = x[::-1]
    body = {"x": x.tolist(), "y": np.sin(2 * np.pi * f0 * x).tolist()}
    r = client.post("/api/spectral/fft", json={**body, "window": "none"}).json()
    k = int(np.argmax(r["mag"] if "mag" in r else r["magnitude"]))
    assert r["freq"][k] == pytest.approx(f0, rel=1e-9)
