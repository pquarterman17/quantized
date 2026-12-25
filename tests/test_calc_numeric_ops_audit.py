"""Wrong numbers found auditing the numeric data operations, each checked against
an independent computation (NIST SP 811, numpy, hand arithmetic)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.corrections import apply_corrections
from quantized.calc.processing import log_derivative
from quantized.calc.unit_convert import unit_convert
from quantized.datastruct import DataStruct


@pytest.mark.parametrize(
    ("value", "from_unit", "to_unit", "expected"),
    [
        (1.0, "atm", "Torr", 760.0),  # 1 Torr = 101325/760 Pa exactly (was 760.0021)
        (760.0, "Torr", "Pa", 101325.0),
        (1.0, "mTorr", "Pa", 0.13332236842105263),
        (1.0, "psi", "Pa", 6894.757293168361),  # SP 811 B.8: 6.894757 E+03
    ],
)
def test_pressure_factors_are_the_sp811_ones(
    value: float, from_unit: str, to_unit: str, expected: float
) -> None:
    assert float(unit_convert(value, from_unit, to_unit)[0]) == pytest.approx(expected, rel=1e-12)


def test_log_derivative_of_repeated_readings_uses_the_mean_at_each_x() -> None:
    x = np.array([1.0, 2.0, 2.0, 2.0, 3.0, 4.0])
    y = np.array([1.0, 3.9, 4.0, 4.1, 9.0, 16.0])  # y = x^2 on average
    ux, uy = np.array([1.0, 2.0, 3.0, 4.0]), np.array([1.0, 4.0, 9.0, 16.0])
    gradient = np.array([3.0, 8.0 / 2.0, 12.0 / 2.0, 7.0])  # MATLAB central differences
    expected = ux / uy * gradient
    np.testing.assert_allclose(log_derivative(x, y), expected[[0, 1, 1, 1, 2, 3]])


@pytest.mark.parametrize("method", ["linear", "pchip", "spline"])
def test_a_descending_reference_background_subtracts_the_same_as_an_ascending_one(
    method: str,
) -> None:
    x = np.linspace(0.0, 10.0, 21)
    bgx = np.linspace(-1.0, 11.0, 13)
    data = DataStruct.create(x, 5.0 + 2.0 * x, labels=["s"], units=["V"])
    for order in (slice(None), slice(None, None, -1)):
        bg = DataStruct.create(bgx[order], (2.0 * bgx)[order], labels=["b"], units=["V"])
        out = apply_corrections(data, {}, bg_dataset=bg, bg_interp=method)
        np.testing.assert_allclose(out.values[:, 0], 5.0, atol=1e-9)
