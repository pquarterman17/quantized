"""Fit model's X range on ONE chosen continuous predictor, checked against statsmodels OLS.

The window applies to the rows whose chosen predictor lies in it (inclusive), after the analysis
view (excluded rows out). The fixture (tests/fixtures/wire/range_fit_model_x.json) is shared with
vitest `fitModelXRange.test.tsx`, which drives the real window and compares the request it sends
with these rows. Here:

* the fixture's subsets are rebuilt from the raw columns (the fixture author's word is not the
  check);
* the server's fit of exactly those rows is statsmodels OLS on them, to 1e-8, and differs from the
  whole data's (a window that changed nothing would pass a vacuous check);
* the same fit goes through the real route, the way the window sends it.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
import statsmodels.api as sm
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
FX = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "range_fit_model_x.json").read_text(
        encoding="utf-8"
    )
)
Y = np.asarray(FX["y"], dtype=float)
A = np.asarray(FX["a"], dtype=float)
B = np.asarray(FX["b"], dtype=float)
VIEW = [r for r in range(len(Y)) if r not in FX["excludedRows"]]


def _rows(col: np.ndarray, lo: float, hi: float) -> list[int]:
    return [r for r in VIEW if lo <= col[r] <= hi]


def _fit(rows: list[int]) -> dict:
    body = {
        "response_name": "y",
        "response": Y[rows].tolist(),
        "factors": [
            {"name": "a", "kind": "continuous", "values": A[rows].tolist()},
            {"name": "b", "kind": "continuous", "values": B[rows].tolist()},
        ],
        "terms": [["a"], ["b"]],
        "center_polynomials": False,
    }
    res = client.post("/api/stats/fit-model", json=body)
    assert res.status_code == 200, res.text
    return res.json()


def _ols(rows: list[int]):
    return sm.OLS(Y[rows], sm.add_constant(np.column_stack([A[rows], B[rows]]))).fit()


def test_the_fixture_subsets_are_the_analysis_view_inside_each_window() -> None:
    assert FX["aSubsetRows"] == _rows(A, FX["aLo"], FX["aHi"])
    assert FX["bSubsetRows"] == _rows(B, FX["bLo"], FX["bHi"])
    # Each window keeps some rows and drops some, and the two predictors keep different rows.
    assert 0 < len(FX["aSubsetRows"]) < len(VIEW)
    assert FX["aSubsetRows"] != FX["bSubsetRows"]
    # An excluded row never comes back in, whatever its value.
    assert not set(FX["excludedRows"]) & set(FX["aSubsetRows"] + FX["bSubsetRows"])


@pytest.mark.parametrize("key", ["a", "b"])
def test_the_recorded_statsmodels_numbers_are_statsmodels_on_the_subset(key: str) -> None:
    rows = FX[f"{key}SubsetRows"]
    ref = _ols(rows)
    rec = FX[f"{key}Ols"]
    np.testing.assert_allclose(rec["params"], ref.params, rtol=1e-9)
    np.testing.assert_allclose(rec["bse"], ref.bse, rtol=1e-9)
    assert rec["rsquared"] == pytest.approx(ref.rsquared, rel=1e-9)
    assert rec["n"] == len(rows)


@pytest.mark.parametrize("key", ["a", "b"])
def test_fit_model_on_the_window_is_statsmodels_ols_on_exactly_those_rows(key: str) -> None:
    rows = FX[f"{key}SubsetRows"]
    got = _fit(rows)
    ref = _ols(rows)
    est = {r["term"]: r for r in got["parameter_estimates"]}
    assert got["n"] == len(rows)
    np.testing.assert_allclose(
        [est["Intercept"]["estimate"], est["a"]["estimate"], est["b"]["estimate"]],
        ref.params,
        rtol=1e-8,
    )
    np.testing.assert_allclose(
        [est["Intercept"]["se"], est["a"]["se"], est["b"]["se"]], ref.bse, rtol=1e-8
    )
    assert got["summary"]["r2"] == pytest.approx(ref.rsquared, rel=1e-8)
    whole = _ols(VIEW)
    assert abs(whole.params[1] - ref.params[1]) > 1e-3  # the window really changed the answer
    assert _fit(VIEW)["n"] == len(VIEW)


def test_save_columns_values_are_statsmodels_fitted_and_residuals_on_the_window_rows() -> None:
    """Save as worksheet under an X window writes the route's fit of the window's rows.

    The fixture's `aColumns` (rows, fitted, residuals) come from statsmodels; the route's answer
    for those rows must equal them, and the whole data's fit must differ (no vacuous window).
    """
    cols = FX["aColumns"]
    rows = cols["rows"]
    assert rows == _rows(A, FX["aLo"], FX["aHi"])
    got = _fit(rows)
    ref = _ols(rows)
    np.testing.assert_allclose(got["predicted"], cols["predicted"], rtol=1e-9, atol=1e-9)
    np.testing.assert_allclose(got["residual"], cols["residual"], rtol=1e-9, atol=1e-9)
    np.testing.assert_allclose(cols["predicted"], ref.fittedvalues, rtol=1e-12, atol=1e-12)
    whole = _fit(VIEW)
    assert len(whole["predicted"]) != len(cols["predicted"])
