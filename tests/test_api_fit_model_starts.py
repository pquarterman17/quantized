"""``quantized.api.fit_model`` handles starts as ``POST /api/fitting/fit`` does."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.api import fit_model
from quantized.app import app

X = np.linspace(0.0, 10.0, 101)


def _app_fit(body: dict[str, Any]) -> dict[str, Any]:
    client = TestClient(app)
    reply = client.post("/api/fitting/fit", json=body)
    assert reply.status_code == 200, reply.text
    out: dict[str, Any] = reply.json()
    return out


@pytest.mark.parametrize("seed", [0, 1])
def test_auto_fit_uses_the_apps_catalogue_fallback(seed: int) -> None:
    x = np.random.default_rng(seed).permutation(X) if seed else X[::-1]
    y = 2.0 * x + 1.0 if seed == 0 else 3.0 * np.tanh(x - 5.0)
    model = "Linear" if seed == 0 else "Tanh"
    ours = fit_model(model, x, y)
    theirs = _app_fit({"model": model, "x": x.tolist(), "y": y.tolist()})
    assert ours["params"] == pytest.approx(theirs["params"], rel=1e-9, abs=1e-9)
    assert ours["start"] == theirs["start"]
    assert ours["warnings"] == theirs["warnings"]


def test_a_stalled_user_start_is_flagged_as_in_the_app() -> None:
    y = 5.0 * np.exp(-((X - 4.0) ** 2) / (2 * 0.8**2))
    p0 = [1.0, 9.9, 0.05]
    ours = fit_model("Gaussian", X, y, p0=p0)
    theirs = _app_fit({"model": "Gaussian", "x": X.tolist(), "y": y.tolist(), "p0": p0})
    assert theirs["exitFlag"] == 0
    assert ours["exitFlag"] == 0
