"""``quantized.api.fit_model`` (``qz run``, exported scripts) fits as the screen does."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.api_fit import fit_model

_X = np.linspace(0.1, 10.0, 40)
# Two peaks and a fixed ripple: one-peak-ish rationals start badly from the guess.
_Y = (np.exp(-(((_X - 3) / 0.3) ** 2)) + 0.6 * np.exp(-(((_X - 7) / 0.3) ** 2))
      + 0.01 * np.sin(37.0 * _X))


@pytest.mark.parametrize("model", ["Gunary", "Holliday", "Rational5"])
def test_library_fit_keeps_the_screen_start(client: TestClient, model: str) -> None:
    body = {"model": model, "x": _X.tolist(), "y": _Y.tolist()}
    screen = client.post("/api/fitting/fit", json=body).json()
    got = fit_model(model, _X, _Y)
    assert screen["start"] == "catalogue"  # the case the retry exists for
    assert got["params"] == pytest.approx(screen["params"], rel=1e-9)
    assert got["exitFlag"] == screen["exitFlag"]
    assert got["warnings"] == screen["warnings"]
