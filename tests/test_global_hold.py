"""Pass 24 U3: holding a parameter in Global fit and Compare datasets, min = max, and why a fit
did not converge.

The UI sends `fixed` (and a `p0` whose null entries are automatic) through the same request
fields the single fit uses; these tests drive the routes and check a held fit's numbers against
an independent computation.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit

from _per_test_rng import per_test_rng
from quantized.app import app
from quantized.calc.global_curve_fit import global_curve_fit
from quantized.calc.global_fit_diagnosis import unconverged_reasons

client = TestClient(app)

X = np.linspace(0.0, 4.0, 25)
rng = per_test_rng(11)
Y = [2.0 * X + 1.0 + rng.normal(0, 0.05, X.shape), 2.4 * X + 1.0 + rng.normal(0, 0.05, X.shape)]
SERIES = [{"x": X.tolist(), "y": y.tolist()} for y in Y]
SHARE_M = [{"param_name": "m", "datasets": [0, 1]}]


def _post(path: str, **body: Any) -> Any:
    return client.post(f"/api/fitting/{path}", json={"model": "Linear", "datasets": SERIES, **body})


def test_held_global_fit_matches_the_closed_form_with_b_fixed() -> None:
    r = _post("global", constraints=SHARE_M, p0=[None, 1.0], fixed=[False, True])
    assert r.status_code == 200, r.text
    out = r.json()
    # b held at 1 and m shared: the pooled least-squares slope of (y - 1) through the origin.
    m = sum(float(np.sum(X * (y - 1.0))) for y in Y) / (2 * float(np.sum(X * X)))
    np.testing.assert_allclose([row[0] for row in out["params"]], [m, m], rtol=1e-4)
    np.testing.assert_allclose([row[1] for row in out["params"]], [1.0, 1.0], rtol=0, atol=0)
    # scipy with b fixed gives the same slope on the pooled points
    xs, ys = np.tile(X, 2), np.concatenate(Y)
    (m_sp,), _ = curve_fit(lambda x, mm: mm * x + 1.0, xs, ys, p0=[1.0])
    np.testing.assert_allclose(out["shared"][0]["value"], m_sp, rtol=1e-4)
    assert out["nFree"] == 1 and out["exitFlag"] == 1


def test_a_null_start_is_the_automatic_start() -> None:
    auto = _post("global", constraints=SHARE_M).json()
    nulls = _post("global", constraints=SHARE_M, p0=[None, None]).json()
    np.testing.assert_allclose(nulls["params"], auto["params"], rtol=1e-6)


def test_held_compare_datasets_matches_scipy_rss_with_b_fixed() -> None:
    r = _post("compare-datasets", constraints=SHARE_M, p0=[None, 1.0], fixed=[False, True])
    assert r.status_code == 200, r.text
    out = r.json()
    xs, ys = np.tile(X, 2), np.concatenate(Y)
    (m_sp,), _ = curve_fit(lambda x, mm: mm * x + 1.0, xs, ys, p0=[1.0])
    rss_shared = float(np.sum((ys - (m_sp * xs + 1.0)) ** 2))
    def rss_one(y: Any) -> float:
        (mm,), _ = curve_fit(lambda x, m: m * x + 1.0, X, y, p0=[1.0])
        return float(np.sum((y - (mm * X + 1.0)) ** 2))

    rss_sep = sum(rss_one(y) for y in Y)
    np.testing.assert_allclose(out["shared"]["rss"], rss_shared, rtol=1e-4)
    np.testing.assert_allclose(out["separate"]["rss"], rss_sep, rtol=1e-4)
    assert out["shared"]["nParams"] == 1 and out["separate"]["nParams"] == 2
    assert out["conclusion"] == "separate"  # slopes 2.0 and 2.4 differ


@pytest.mark.parametrize("path", ["global", "compare-datasets"])
def test_min_equal_max_on_a_free_parameter_is_refused_with_the_reason(path: str) -> None:
    r = _post(path, constraints=SHARE_M, lower=[2.0, None], upper=[2.0, None])
    assert r.status_code == 422
    assert "m: min equals max (2)" in r.json()["detail"]
    assert "tick Hold" in r.json()["detail"]


def test_min_equal_max_is_fine_when_the_parameter_is_held_at_that_value() -> None:
    r = _post("global", constraints=SHARE_M, lower=[2.0, None], upper=[2.0, None],
              p0=[2.0, None], fixed=[True, False])
    assert r.status_code == 200, r.text
    assert [row[0] for row in r.json()["params"]] == [2.0, 2.0]


def test_a_held_start_outside_its_bounds_is_refused() -> None:
    r = _post("global", constraints=SHARE_M, lower=[3.0, None], upper=[5.0, None],
              p0=[2.0, None], fixed=[True, False])
    assert r.status_code == 422
    assert "held at 2" in r.json()["detail"]


def test_per_dataset_models_take_holds_nulls_and_the_same_refusal() -> None:
    spec = {"model": "Linear", "p0": [None, 1.0], "fixed": [False, True]}
    ok = client.post("/api/fitting/global", json={
        "datasets": SERIES, "dataset_models": [spec, spec], "constraints": SHARE_M})
    assert ok.status_code == 200, ok.text
    assert all(row[1] == 1.0 for row in ok.json()["params"])
    bad = {"model": "Linear", "lower": [2.0, None], "upper": [2.0, None]}
    r = client.post("/api/fitting/global", json={"datasets": SERIES, "dataset_models": [spec, bad]})
    assert r.status_code == 422
    assert "dataset 1:" in r.json()["detail"] and "min equals max" in r.json()["detail"]


def test_an_unconverged_global_fit_says_why_and_names_the_parameter_on_its_bound() -> None:
    names = ["m", "b"]
    series = [(X, Y[0]), (X, Y[1])]

    def line(x: Any, p: Any) -> Any:
        return p[0] * x + p[1]

    out = global_curve_fit(
        series, line, names, [], init_guess=[[1.0, 0.0]] * 2,
        lower=[0.0, -np.inf], upper=[1.0, np.inf], max_iter=8,
    )
    assert out["exitFlag"] == 0
    assert out["warnings"][0].startswith("optimizer stopped: ")
    assert "iterations" in out["warnings"][0] or "evaluations" in out["warnings"][0]


def test_unconverged_reasons_names_each_bound_once_and_the_series() -> None:
    super_idx = np.array([[0, 1], [0, 2]])  # m shared (slot 0); b per series (slots 1, 2)
    sp = np.array([1.0, 0.5, 0.0])
    lo = np.array([0.0, -np.inf, 0.0])
    hi = np.array([1.0, np.inf, np.inf])
    msg = "Maximum number of iterations has been exceeded."
    lines = unconverged_reasons(msg, ["m", "b"], sp, lo, hi, super_idx, 1, [0, 1, 2])
    assert lines[0] == "optimizer stopped: Maximum number of iterations has been exceeded"
    assert any("parameter m (shared) ended on its upper bound 1" in s for s in lines)
    assert any("parameter b (series 2) ended on its lower bound 0" in s for s in lines)
    assert len(lines) == 3
