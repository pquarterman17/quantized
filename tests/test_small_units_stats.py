"""Audit 2026-12-26 A2, A6, A9: statistics that must not depend on the unit of Y."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.stats import linregress

from quantized.app import create_app
from quantized.calc.stats import lin_regress

SCALES = [1e-15, 1e-12, 1e-9, 1e-6, 1e-3, 1.0, 1e6, 1e9]
client = TestClient(create_app())

X = np.linspace(0.0, 10.0, 50)
_NOISE = np.random.default_rng(0).standard_normal(X.size)
LINE = 2.0 * X + 1.0 + _NOISE
DATA = {"line": LINE, "noise": _NOISE}


# ── A2: linear regression ───────────────────────────────────────────────────


@pytest.mark.parametrize("name", DATA)
@pytest.mark.parametrize("k", SCALES)
def test_regression_matches_scipy_at_every_scale(name: str, k: float) -> None:
    y = DATA[name]
    ref = linregress(X, y)  # at scale 1
    out = lin_regress(X, y * k, order=1)
    assert out["R2"] == pytest.approx(ref.rvalue**2, rel=1e-9)
    t = ref.slope / ref.stderr
    assert out["fStat"] == pytest.approx(t**2, rel=1e-9)
    assert out["fPvalue"] == pytest.approx(ref.pvalue, rel=1e-8)
    assert out["coeffs"] / k == pytest.approx([ref.intercept, ref.slope], rel=1e-9)
    assert out["se"] / k == pytest.approx([ref.intercept_stderr, ref.stderr], rel=1e-9)
    assert out["tStats"][1] == pytest.approx(t, rel=1e-9)
    assert out["pValues"][1] == pytest.approx(ref.pvalue, rel=1e-8)


def test_regression_route_at_a_small_scale() -> None:
    res = client.post("/api/stats/regression",
                      json={"x": X.tolist(), "y": (LINE * 1e-12).tolist(), "order": 1})
    assert res.status_code == 200, res.text
    assert res.json()["R2"] == pytest.approx(linregress(X, LINE).rvalue ** 2, rel=1e-9)


@pytest.mark.parametrize("value", [0.0, 0.1, 5e-12, 3e9])
def test_regression_of_constant_y_claims_nothing(value: float) -> None:
    out = lin_regress(X, np.full(X.size, value), order=1)
    assert np.isnan(out["R2"]) and np.isnan(out["fStat"]) and np.isnan(out["fPvalue"])
    res = client.post("/api/stats/regression",
                      json={"x": X.tolist(), "y": [value] * X.size, "order": 1})
    assert res.status_code == 200, res.text
    assert res.json()["R2"] is None


@pytest.mark.parametrize("k", SCALES)
def test_regression_of_an_exact_line_stays_significant(k: float) -> None:
    out = lin_regress(X, (2.0 * X + 1.0) * k, order=1)
    assert out["R2"] == pytest.approx(1.0, abs=1e-12)
    assert np.isfinite(out["fStat"]) and out["fStat"] > 1e20
    assert out["fPvalue"] < 1e-100 and out["pValues"][1] < 1e-100


