"""Audit: rank-deficient / constant inputs must be refused, not answered with noise."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.stats import pca_analysis
from quantized.calc.stats_cluster_common import standardize_columns
from quantized.calc.stats_multivar import (
    multiple_regression,
    partial_correlation,
    stepwise_regression,
)

X = np.array([4.1, -0.3, 2.2, 7.9, 1.0, 5.5, 3.3, -2.0, 6.1, 0.4, 2.9, 8.8])
Y = np.array([1.2, 0.1, 2.4, 3.3, 0.7, 2.0, 1.9, -1.0, 2.8, 0.2, 1.1, 4.0])


@pytest.mark.parametrize("second", [X * 0.1 + 0.3, np.full(X.size, 0.1)])
def test_regression_refuses_collinear_or_constant_predictors(second: np.ndarray) -> None:
    with pytest.raises(ValueError, match="singular"):
        multiple_regression([X, second], Y)


def test_regression_is_accurate_for_badly_conditioned_predictors() -> None:
    t = np.linspace(2000.0, 2001.0, 20)
    u = t - 2000.5
    y = 3.0 + 2.0 * u - 5.0 * u**2
    out = multiple_regression([t, t**2], y)
    # y = b0 + b1 t + b2 t^2 expanded about 2000.5
    want = [3.0 - 2.0 * 2000.5 - 5.0 * 2000.5**2, 2.0 + 10.0 * 2000.5, -5.0]
    assert out["coeffs"] == pytest.approx(want, rel=1e-5)


def test_regression_standard_errors_match_the_normal_equations() -> None:
    x = np.column_stack([X, Y**2])
    out = multiple_regression(x, Y)
    d = np.column_stack([np.ones(X.size), x])
    beta = np.linalg.lstsq(d, Y, rcond=None)[0]
    s2 = np.sum((Y - d @ beta) ** 2) / (X.size - 3)
    assert out["coeffs"] == pytest.approx(beta, rel=1e-10)
    assert out["se"] == pytest.approx(np.sqrt(s2 * np.diag(np.linalg.inv(d.T @ d))), rel=1e-10)


@pytest.mark.parametrize("cols", [[X, 2 * X, Y], [X, Y, np.full(X.size, 0.1)]])
def test_partial_correlation_refuses_undefined_inputs(cols: list[np.ndarray]) -> None:
    with pytest.raises(ValueError, match="undefined"):
        partial_correlation(cols)


def test_constant_column_is_not_blown_up_by_scaling() -> None:
    const = np.full(7, 0.1)
    data = np.column_stack([np.arange(7.0), const])
    assert const.std(ddof=1) > 0  # the rounding this guards against
    for center in (True, False):
        out = pca_analysis(data, center=center, scale=True)
        assert np.abs(out["score"]).max() < 10
    with pytest.raises(ValueError, match="constant"):
        standardize_columns(data, "zscore")


@pytest.mark.parametrize(
    ("extra", "excluded"),
    [
        ([lambda x: 2 * x, lambda x: 3 * x], [1, 2]),
        ([lambda x: np.full(x.size, 1.0), lambda x: np.full(x.size, 2.0)], [1, 2]),
    ],
)
def test_backward_stepwise_sets_redundant_columns_aside(
    extra: list, excluded: list[int]
) -> None:
    x = np.arange(10.0)
    y = 2 * x + np.sin(x)
    got = stepwise_regression([x, *(f(x) for f in extra)], y, direction="backward")
    assert got["selected"] == [0]
    skipped = [h["index"] for h in got["history"] if h["action"].startswith("excluded")]
    assert skipped == excluded
