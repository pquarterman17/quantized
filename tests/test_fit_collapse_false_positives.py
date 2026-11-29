"""Wave 23: the pole-collapse guard's thresholds against every Dhyperbl fixture we have.

``calc.fit_collapse`` flags two poles within 5% of the x span of each other with
lag-1 residual autocorrelation above 0.5 (chosen on synthetic data in wave 22).
Dhyperbl is the only registry model with two pole parameters. Swept here: Origin's
own fixture (``fit_dhyperbl``, realdata), the pass-19 sheet shapes and the planted
recovery case, each over several noise seeds, through ``POST /api/fitting/fit``.

Measured (150 noise seeds on the fixture's own fitted curve and noise level): no
fit flagged; the largest lag-1 was 0.32 and the closest poles 3.6% of the span.
The fixture's own fit has its poles 3.7% apart, INSIDE the 5% tie distance, so
there the lag-1 test alone is what keeps a sound fit from being flagged
(its lag-1 is -0.08). Thresholds are left unchanged: no false positive was found.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_collapse import SYSTEMATIC
from quantized.calc.fit_models import evaluate

client = TestClient(app)
TOOLS = Path(__file__).resolve().parents[1] / "tools" / "origin_oracle"
sys.path.insert(0, str(TOOLS))

SHEETS = {
    "one pole inside": [1.5, -2.35, 2.0, 4.13, 0.3],
    "both poles inside": [2.0, -6.1, 1.5, -2.35, 0.3],
    "poles outside": [1.5, 0.8, 2.0, 4.1, 0.3],
}
MARGIN = 0.4  # a sound fit's lag-1 must stay clear of the guard's 0.5


def _fit_and_lag1(x: np.ndarray, y: np.ndarray, **extra: object) -> tuple[dict, float]:  # type: ignore[type-arg]
    body = {"model": "Dhyperbl", "x": x.tolist(), "y": y.tolist(), **extra}
    resp = client.post("/api/fitting/fit", json=body)
    assert resp.status_code == 200, resp.text
    r = resp.json()
    e = (y - np.asarray(r["yFit"]))[np.argsort(x, kind="stable")]
    return r, float(e[:-1] @ e[1:] / (e @ e))


def _assert_not_flagged(r: dict, lag1: float, label: str) -> None:  # type: ignore[type-arg]
    assert not any("collapsed" in w for w in r["warnings"]), f"{label}: flagged, lag-1 {lag1:.3f}"
    assert lag1 < MARGIN < SYSTEMATIC, f"{label}: lag-1 {lag1:.3f} is near the guard's threshold"


@pytest.mark.parametrize("sheet", list(SHEETS))
def test_pass19_sheet_shapes_are_never_flagged(sheet: str) -> None:
    x = np.geomspace(0.1, 10.0, 60)
    truth = np.asarray(evaluate("Dhyperbl", x, np.asarray(SHEETS[sheet], float)), float)
    for seed in range(8):
        y = truth + np.random.default_rng(seed).normal(0, 0.01, x.size)
        r, lag1 = _fit_and_lag1(x, y)
        _assert_not_flagged(r, lag1, f"{sheet} seed {seed}")


def test_planted_recovery_case_is_never_flagged() -> None:
    x = np.linspace(0, 50, 401)
    truth = np.asarray(evaluate("Dhyperbl", x, np.asarray([3.0, 1.0, 2.0, 10.0, 0.05])), float)
    for seed in range(5):
        y = truth + np.random.default_rng(seed).normal(0, 0.002, x.size)
        r, lag1 = _fit_and_lag1(x, y)
        _assert_not_flagged(r, lag1, f"planted seed {seed}")


@pytest.mark.realdata
def test_origin_fixture_with_tied_poles_is_not_flagged_and_stays_below_threshold() -> None:
    from _origin_oracle_fit import read_fit  # noqa: PLC0415
    from _origin_oracle_fixture import load_fixture  # noqa: PLC0415

    f = read_fit(load_fixture("fit_dhyperbl"))
    span = float(np.ptp(f.x))
    # The fixture's poles ARE within the 5% tie distance: only the residual test can clear it.
    assert abs(f.params[1] - f.params[3]) / span < 0.05
    for label, extra in (("auto", {}), ("origin start", {"p0": [float(v) for v in f.start]})):
        r, lag1 = _fit_and_lag1(f.x, f.y, **extra)
        _assert_not_flagged(r, lag1, label)
    base = np.asarray(evaluate("Dhyperbl", f.x, np.asarray(f.params, float)), float)
    sd = float(np.std(f.y - base))
    for seed in range(12):
        y = base + np.random.default_rng(seed).normal(0, sd, f.x.size)
        r, lag1 = _fit_and_lag1(f.x, y)
        _assert_not_flagged(r, lag1, f"fixture noise seed {seed}")
