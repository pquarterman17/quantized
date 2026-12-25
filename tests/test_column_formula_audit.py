"""Regressions from the formula-engine audit; expected values are hand arithmetic."""

from __future__ import annotations

import math

import numpy as np

from quantized.calc.column_formula import evaluate_formula
from quantized.datastruct import DataStruct


def _column(expr: str, rows: list[list[float]]) -> np.ndarray:
    values = np.array(rows, dtype=float)
    data = DataStruct.create(
        np.arange(len(rows)), values, labels=["c"] * values.shape[1], units=[""] * values.shape[1]
    )
    return evaluate_formula(data, expr)


def test_between_open_ended_range_is_not_blank() -> None:
    inf, nan = math.inf, math.nan
    out = _column("between(A, B, C)", [[5, -inf, inf], [nan, 0, 1], [2, 3, 4]])
    np.testing.assert_array_equal(out, [1.0, nan, 0.0])


def test_gcd_lcm_past_int64() -> None:
    # 2**70 = 2**70 * 1; gcd(2**70, 2**66) = 2**66, lcm = 2**70. int64 overflowed here.
    rows = [[2.0**70, 2.0**66], [12, 18], [0, 5]]
    np.testing.assert_array_equal(_column("gcd(A, B)", rows), [2.0**66, 6.0, 5.0])
    np.testing.assert_array_equal(_column("lcm(A, B)", rows), [2.0**70, 36.0, 0.0])
