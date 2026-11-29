"""The picker's start-grid kinds that reach Origin's optimum on five fixtures (wave 22).

Each case is the shape of an Origin planted fixture (parameters read off the
fixture, data drawn here so CI needs no corpus). The corpus-backed assertion
that the picker reaches Origin's own residual is
``test_fit_lib_gaps.test_picker_reaches_origins_residual_on_its_own_fixture``,
where these five are no longer strict xfails.

* BETMod: a pole at x = 1 in every curve (the linear start is weighted by y).
* Pow2P3: a negative rate ``a`` and exponent ``b`` (kinds ``k``/``e``).
* BiDoseResp: ``p`` outside (0, 1), two steps of opposite sign (kind ``pu``).
* ECS: a skewed peak whose model centre is 0.8 widths from its maximum (``pkxs``)
  with shape terms beyond +-1 (``c3w``).
* ExpAssocDelay2: two delays; the grid is no longer thinned past the second one.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_models import evaluate

client = TestClient(app)
X = np.linspace(0.2, 6.0, 60)

CASES = {
    "BETMod": [0.11636, -0.80996],
    "Pow2P3": [-0.164, -0.81852],
    "BiDoseResp": [-2.03038, 2.13064, 1.93921, 3.62285, 2.42224, 2.12943, 1.76068],
    "ECS": [0.98502, 1.7455, 5.1389, 0.44365, -1.91788, -0.8381],
    "ExpAssocDelay2": [0.81587, 2.99014, 0.64791, 1.90016, 2.46269, 0.42922, 0.83194],
}


@pytest.mark.parametrize("name", list(CASES))
def test_picker_reaches_the_noise_floor_on_the_fixture_shape(name: str) -> None:
    truth = np.asarray(evaluate(name, X, np.asarray(CASES[name], float)), float)
    rng = np.random.default_rng(sum(map(ord, name)))
    y = truth + rng.normal(0, 0.003 * float(np.median(np.abs(truth)) + np.std(truth)), X.shape)
    body: dict[str, Any] = {"model": name, "x": X.tolist(), "y": y.tolist()}
    resp = client.post("/api/fitting/fit", json=body)  # no p0: the picker's start
    assert resp.status_code == 200, resp.text
    r = resp.json()
    fitted = np.asarray(r["yFit"], float)
    floor = float(np.sum((y - truth) ** 2))  # SSR of the planted parameters themselves
    assert float(np.sum((y - fitted) ** 2)) <= 1.05 * floor, name
    assert r["exitFlag"] == 1
    # The curve shown is what the independent evaluator makes of the returned parameters.
    again = np.asarray(evaluate(name, X, np.asarray(r["params"], float)), float)
    np.testing.assert_allclose(again, fitted, rtol=1e-9, atol=1e-9 * float(np.ptp(y)))
