"""Field units: every spelling reads as the right amount of field, or is refused.

A field unit read wrongly is a wrong number in every Hc, every susceptibility and every
isotherm, so each factor here is checked against its own definition."""

from __future__ import annotations

import math

import pytest

from quantized.calc.magnetic_isotherms import field_units
from quantized.calc.magnetometry import convert_mag_units
from quantized.calc.magnetometry_units import canonical_field_unit, field_factor

# (unit, Oe per one of it): 1 G = 1 Oe (CGS), 1 T = 1e4 G, 1 A/m = 4 pi / 1000 Oe.
OE_PER = [
    ("Oe", 1.0), ("kOe", 1e3), ("G", 1.0), ("kG", 1e3), ("mT", 10.0), ("T", 1e4), ("µT", 1e-2),
    ("A/m", 4 * math.pi / 1e3), ("kA/m", 4 * math.pi),
]


@pytest.mark.parametrize(("unit", "oe"), OE_PER)
def test_each_field_unit_converts_to_oe_by_its_definition(unit: str, oe: float) -> None:
    factor, ok, _ = field_factor(unit, "Oe")
    assert ok and factor == pytest.approx(oe, rel=1e-12)
    back, ok_back, _ = field_factor("Oe", unit)
    assert ok_back and back == pytest.approx(1 / oe, rel=1e-12)


@pytest.mark.parametrize(
    ("spelled", "canonical"),
    [("koe", "kOe"), ("KOe", "kOe"), ("gauss", "G"), ("kGauss", "kG"), ("tesla", "T"),
     ("uT", "µT"), ("Am-1", "A/m"), ("kA m^-1", "kA/m")],
)
def test_spellings_are_one_unit(spelled: str, canonical: str) -> None:
    assert canonical_field_unit(spelled) == canonical


@pytest.mark.parametrize("unit", ["g", "kg", "MT", "ma/m", "furlong", ""])
def test_a_mass_or_unknown_unit_is_refused_never_read_as_a_field(unit: str) -> None:
    _, ok, reason = field_factor(unit, "Oe")
    assert not ok and "Unknown" in reason


def test_convert_mag_units_koe_to_tesla_and_unknown_leaves_data_alone() -> None:
    x, _, x_unit, _, warning = convert_mag_units([10.0], [1.0], from_field="kOe", to_field="T")
    assert x[0] == pytest.approx(1.0) and x_unit == "T" and warning == ""
    x2, _, unit2, _, warning2 = convert_mag_units([10.0], [1.0], from_field="kg", to_field="T")
    assert x2[0] == 10.0 and unit2 == "kg" and "Unknown source" in warning2


@pytest.mark.parametrize(("unit", "oe"), OE_PER)
def test_isotherm_field_factors_agree_with_the_oe_table(unit: str, oe: float) -> None:
    tesla, a_per_m = field_units(unit)
    assert tesla == pytest.approx(oe * 1e-4, rel=1e-12)
    assert a_per_m == pytest.approx(oe * 1e3 / (4 * math.pi), rel=1e-12)
