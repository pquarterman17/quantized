"""Names and units of derivative and integral outputs (S18 smaller item).

Absorbance differentiated against wavelength came out as "Absorbance (AU/nm)"; the integral of
that derivative as "AU/nm*nm". Now dAbsorbance/dWavelength (AU/nm), and the integral back in AU.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.corrections import apply_corrections
from quantized.calc.transform_units import derived_label, unit_product, unit_quotient
from quantized.calc.unit_convert import unit_convert
from quantized.datastruct import DataStruct


def _spectrum() -> DataStruct:
    x = np.linspace(400.0, 800.0, 41)
    return DataStruct.create(
        x, np.exp(-0.5 * ((x - 600) / 40) ** 2), labels=["Absorbance"], units=["AU"],
        metadata={"x_column_name": "Wavelength", "x_column_unit": "nm", "xUnit": "nm"},
    )


@pytest.mark.parametrize(
    ("mode", "label", "unit"),
    [
        ("dY/dX", "dAbsorbance/dWavelength", "AU/nm"),
        ("d²Y/dX²", "d²Absorbance/dWavelength²", "AU/nm^2"),
        ("∫Y dx", "∫Absorbance dWavelength", "AU*nm"),
        ("dlog/dlog", "dlog(Absorbance)/dlog(Wavelength)", ""),
    ],
)
def test_derivative_and_integral_outputs_are_named_and_given_units(
    mode: str, label: str, unit: str
) -> None:
    out = apply_corrections(_spectrum(), {"derivativeMode": mode})
    assert out.labels == (label,)
    assert out.units == (unit,)


def test_the_integral_of_a_derivative_is_in_the_unit_it_started_with() -> None:
    assert unit_product("AU/nm", "nm") == "AU"
    assert unit_product("nm", "AU/nm") == "AU"
    assert unit_quotient("AU*nm", "nm") == "AU"
    assert unit_product("V", "s") == "V*s"  # nothing to cancel: as before
    # "A/V*mm" reads as A/(V*mm) (everything after the first "/" is denominator).
    assert unit_product("A/V", "mm") == "A*mm/V"


def _si(unit: str) -> tuple[list[float], float]:
    """Dimensions and SI scale as the app's own unit parser reads ``unit``."""
    if not unit:
        return [0.0] * 7, 1.0
    info = unit_convert(1.0, unit, unit)[1]["fromParsed"]
    return list(info["dims"]), float(info["scale"])


@pytest.mark.parametrize(
    ("y", "x"),
    [
        ("emu/g", "Oe"),  # read back as emu/(g*Oe) when spelled "emu/g*Oe"
        ("V", "mm/s"),  # "V/mm/s" is V/(mm*s)
        ("V", "rad/s"),
        ("A", "1/nm"),  # "A/1/nm" is A/nm, not A*nm
        ("V/s", "A/V"),
        ("emu*Oe/g", "Oe"),
        ("J/mol/K", "K"),
    ],
)
def test_units_of_fractions_multiply_and_divide_as_dimensions_do(y: str, x: str) -> None:
    (dy, sy), (dx, sx) = _si(y), _si(x)
    for unit, sign, power in (
        (unit_product(y, x), 1, 1),
        (unit_quotient(y, x), -1, 1),
        (unit_quotient(y, x, 2), -1, 2),
    ):
        dims, scale = _si(unit)
        assert dims == pytest.approx([a + sign * power * b for a, b in zip(dy, dx, strict=True)])
        assert scale == pytest.approx(sy * sx ** (sign * power), rel=1e-12)


def test_derivative_of_an_integral_of_a_fraction_returns_its_unit() -> None:
    assert unit_quotient(unit_product("emu/g", "Oe"), "Oe") == "emu/g"
    assert unit_product(unit_quotient("emu/g", "Oe"), "Oe") == "emu/g"


def test_a_blank_name_or_another_mode_is_left_alone() -> None:
    assert derived_label("dY/dX", "", "x") == ""
    assert derived_label("None", "Absorbance", "Wavelength") == "Absorbance"
    assert derived_label("dY/dX", "Current", "") == "dCurrent/dx"
