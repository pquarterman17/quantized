"""Regression tests for the spectroscopy / signal-processing audit."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.spectral import fft_filter

client = TestClient(create_app())


def test_fft_filter_refuses_flat_top() -> None:
    x = np.arange(1000) / 1000.0
    y = np.sin(2 * np.pi * 5 * x)
    with pytest.raises(ValueError, match="flat-top"):
        fft_filter(x, y, cutoff=30, window="flattop")


def test_snip_route_refuses_a_trace_with_no_positive_value() -> None:
    x = np.linspace(0, 100, 501)
    y = np.exp(-0.5 * ((x - 50) / 2) ** 2) - 5.0
    body = {"x": x.tolist(), "y": y.tolist(), "method": "snip"}
    res = client.post("/api/baseline/estimate", json=body)
    assert res.status_code == 422
    assert "SNIP" in res.json()["detail"]
    ok = client.post("/api/baseline/estimate", json={**body, "y": (y + 10).tolist()})
    assert ok.status_code == 200


@pytest.mark.parametrize("window", [0.0, -5.0])
def test_snip_route_refuses_a_non_positive_window(window: float) -> None:
    x = np.linspace(0, 100, 501)
    body = {"x": x.tolist(), "y": (x + 1).tolist(), "method": "snip", "max_window_deg": window}
    assert client.post("/api/baseline/estimate", json=body).status_code == 422
