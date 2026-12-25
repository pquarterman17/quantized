"""Derivative units against the app's own unit parser (dimension and scale)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.corrections import _interp_zero_fill
from quantized.calc.transform_units import unit_quotient
from quantized.calc.unit_convert import unit_convert


def _parsed(unit: str) -> tuple[list[float], float]:
    info = unit_convert(1.0, unit, unit)[1]["fromParsed"]
    return np.asarray(info["dims"], float).tolist(), float(info["scale"])


@pytest.mark.parametrize("x", ["J/mol/K", "A*m^2/kg", "W/m^2/K", "emu / g", "mm/s"])
def test_derivative_by_a_fraction_unit_has_its_dimensions(x: str) -> None:
    v_dims, v_scale = _parsed("V")
    x_dims, x_scale = _parsed(x.replace(" ", ""))
    dims, scale = _parsed(unit_quotient("V", x))
    assert dims == [a - b for a, b in zip(v_dims, x_dims, strict=True)]
    assert scale == pytest.approx(v_scale / x_scale)


@pytest.mark.parametrize("x", ["m/s^2", "V/cm^2", "A/m²"])
def test_second_derivative_does_not_double_brackets_or_powers(x: str) -> None:
    assert unit_quotient("V", x, 2) == f"V/({x})^2"


def test_a_background_row_with_no_x_is_ignored() -> None:
    nan = float("nan")
    out = _interp_zero_fill(
        np.array([0.0, 1.0, nan, 3.0, 4.0]), np.full(5, 2.0), np.array([1.0, 5.0]), "linear"
    )
    assert out.tolist() == [2.0, 0.0]
