"""Every usual spelling of an atoms-per-volume unit is a concentration (one reader)."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.sims_region import region_measures
from quantized.calc.sims_units import areal_dose_unit, volume_concentration
from quantized.datastruct import DataStruct

CM3 = [
    "atoms/cc", "at/cc", "atoms/cm3", "atoms/cm^3", "atoms/cm³", "at.cm-3", "cm-3", "cm^-3",
    "1/cm3", "/cm3", "ATOMS/CC", "Atoms/Cm^3", "atoms / cm3", "at/cm**3", 
    "atoms.cm^-3", "cm⁻³", "atoms/cm^(3)",
]  # fmt: skip


@pytest.mark.parametrize("unit", CM3)
def test_cm3_spellings_are_volume_concentrations(unit: str) -> None:
    got = volume_concentration(unit)
    assert got is not None, unit
    assert got[1] == 1.0
    assert areal_dose_unit(unit) is not None


@pytest.mark.parametrize("unit", ["atoms/m3", "at/m^3", "m-3", "1/m3"])
def test_per_m3_is_converted(unit: str) -> None:
    got = volume_concentration(unit)
    assert got is not None
    assert got[1] == pytest.approx(1e-6)


@pytest.mark.parametrize("unit", ["counts", "c/s", "cps", "at%", "atom%", "atoms", "", "atoms/cm2",
                                  "atoms/cm", "ppm", "atoms/s", "cc", "atoms/nm3"])  # fmt: skip
def test_not_a_concentration_gets_no_dose(unit: str) -> None:
    assert volume_concentration(unit) is None
    assert areal_dose_unit(unit) is None


def _dose(unit: str) -> dict:
    x = np.array([0.0, 10.0, 20.0, 30.0, 40.0])
    y = np.array([1e18, 3e18, 5e18, 3e18, 1e18])
    ds = DataStruct.create(
        list(x), y[:, None], labels=["B"], units=[unit],
        metadata={"x_column_name": "Depth", "x_column_unit": "nm"},
    )  # fmt: skip
    return region_measures(ds, lo=0, hi=40)["species"][0]


def test_atoms_per_cc_dose_equals_the_trapezoid_in_cm() -> None:
    # trapezoid by hand: 10 nm * (0.5+3+5+3+0.5)e18 = 1.2e20 atoms/cc nm = 1.2e13 atoms/cm^2
    sp = _dose("atoms/cc")
    assert sp["integral_kind"] == "areal-dose"
    assert sp["integral"] == pytest.approx(1.2e13, rel=1e-12)
    assert sp["integral_unit"] == "atoms/cm^2"


def test_atoms_per_m3_dose_is_converted_to_cm() -> None:
    sp = _dose("atoms/m3")  # 1e-6 per cm3
    assert sp["integral"] == pytest.approx(1.2e13 * 1e-6, rel=1e-12)


def test_counts_get_no_dose() -> None:
    sp = _dose("counts")
    assert sp["integral_kind"] == "raw"
