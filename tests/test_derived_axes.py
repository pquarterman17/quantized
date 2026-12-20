"""Names and units of derivative and integral outputs (S18 smaller item).

Absorbance differentiated against wavelength came out as "Absorbance (AU/nm)"; the integral of
that derivative as "AU/nm*nm". Now dAbsorbance/dWavelength (AU/nm), and the integral back in AU.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.corrections import apply_corrections
from quantized.calc.transform_units import derived_label, unit_product, unit_quotient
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
    assert unit_product("A/V", "mm") == "A/V*mm"


def test_a_blank_name_or_another_mode_is_left_alone() -> None:
    assert derived_label("dY/dX", "", "x") == ""
    assert derived_label("None", "Absorbance", "Wavelength") == "Absorbance"
    assert derived_label("dY/dX", "Current", "") == "dCurrent/dx"
