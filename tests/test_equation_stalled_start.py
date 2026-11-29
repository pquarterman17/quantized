"""``POST /api/fitting/equation/fit`` flags a fit that stalled on a typed start.

The same predicate as ``/fit`` (``calc.fit_start_fallback.flag_stalled_user_start``):
the typed start and its parameters are never replaced, held values skip the
check, and an all-blank (automatic) start has nothing to compare against.
Origin's FarazdaghiHarris start ``a = -3975, b = 3977, c = 5e-6`` is the
cancelling pair on a ridge that the stall check was written for.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
FIT = "/api/fitting/equation/fit"
EQUATION = "1/(a + b*x^c)"
X = np.linspace(0.2, 6.0, 60)
TRUTH = [1.836, 1.001, -3.012]
STALLED = [-3975.0, 3977.0, 5e-6]


def _y() -> np.ndarray:
    a, b, c = TRUTH
    rng = np.random.default_rng(7)
    clean = 1.0 / (a + b * X**c)
    return clean + rng.normal(0.0, 0.01 * float(np.ptp(clean)), X.size)


def _post(guesses: list[float | None] | None, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {"equation": EQUATION, "x": X.tolist(), "y": _y().tolist(), **extra}
    if guesses is not None:
        body["guesses"] = guesses
    resp = client.post(FIT, json=body)
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def test_stalled_typed_start_is_flagged_not_replaced() -> None:
    r = _post(STALLED)
    assert r["exitFlag"] == 0
    assert any("stalled from the start values given" in w for w in r["warnings"])
    assert r["p0"] == STALLED  # the typed start is reported as theirs
    assert abs(float(r["params"][1])) > 1000  # still the stalled ridge, not swapped


def test_sound_typed_start_and_blank_start_are_not_flagged() -> None:
    for guesses in ([1.0, 1.0, 1.0], [None, None, None], None):
        r = _post(guesses)
        assert not any("stalled from the start" in w for w in r["warnings"]), guesses
        assert r["exitFlag"] == 1, guesses


def test_held_values_skip_the_stall_check() -> None:
    r = _post(STALLED, fixed=[False, False, True])
    assert not any("stalled from the start" in w for w in r["warnings"])
