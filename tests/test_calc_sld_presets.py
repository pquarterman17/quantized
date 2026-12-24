"""The material table agrees with its own formula and density.

The table was ported from MATLAB with several values that do not follow from
the row's formula and mass density (Al2O3 X-ray SLD 27 % low, Si3N4 neutron
SLD half, TiN neutron SLD of the wrong sign, Au/Pt/Cu absorption 15-60 times
too small, every other absorption 0). X-ray values are checked against
``calc.sld_formula`` (periodictable, the NCNR calculator's engine); neutron
values against the Sears / NIST coherent scattering lengths written out here,
because periodictable uses other values for some elements (Au, Ti).
"""

from __future__ import annotations

import re

import periodictable
import pytest

from quantized.calc.sld import refl_sld_presets
from quantized.calc.sld_formula import sld_from_formula

# Rows whose "formula" field is a trade abbreviation, not a chemical formula.
_REAL_FORMULA = {"Polystyrene": "C8H8", "PMMA": "C5H8O2", "Polyethylene": "C2H4"}
# Composition-dependent glass: no single formula to check against.
_SKIP = {"Air / Vacuum", "Glass (borosilicate)"}
_ROWS = [p for p in refl_sld_presets() if p["name"] not in _SKIP]

# Bound coherent scattering lengths, fm (V. F. Sears, Neutron News 3 (1992) 26; NIST NCNR).
_SEARS_FM = {
    "H": -3.7390, "D": 6.671, "C": 6.6460, "N": 9.36, "O": 5.803, "Al": 3.449, "Si": 4.1491,
    "Ti": -3.438, "Cr": 3.635, "Fe": 9.45, "Co": 2.49, "Ni": 10.3, "Cu": 7.718, "Pd": 5.91,
    "Ag": 5.922, "Hf": 7.77, "Ta": 6.91, "Pt": 9.60, "Au": 7.63,
}  # fmt: skip


def _sears_sld(formula: str, density: float) -> float:
    """Neutron SLD in A^-2."""
    parts = {el: int(n or 1) for el, n in re.findall(r"([A-Z][a-z]?)([0-9]*)", formula)}
    mass = sum(
        n * (periodictable.D if el == "D" else periodictable.elements.symbol(el)).mass
        for el, n in parts.items()
    )
    per_a3 = density / mass * 6.02214076e23 * 1e-24
    return float(per_a3 * sum(n * _SEARS_FM[el] for el, n in parts.items()) * 1e-5)


@pytest.mark.parametrize("row", _ROWS, ids=[p["name"] for p in _ROWS])
def test_preset_follows_from_formula_and_density(row: dict[str, object]) -> None:
    name = str(row["name"])
    formula = _REAL_FORMULA.get(name, str(row["formula"]))
    ref = sld_from_formula(formula, float(row["density"]))
    assert float(row["sldN"]) == pytest.approx(
        _sears_sld(formula, float(row["density"])), rel=0.01
    ), f"{name} sldN"
    want = {"sldX": ref["xray"]["sld_real"], "sldImag": ref["xray"]["sld_imag"]}
    for key, value in want.items():
        assert float(row[key]) == pytest.approx(value * 1e-6, rel=0.02), f"{name} {key}"


def test_sapphire_x_ray_sld_by_hand() -> None:
    # r_e * N * (Z + f'), N = 3.97 / 101.96 * N_A per cm^3, electrons 50 plus ~0.35 of f'.
    n_per_a3 = 3.97 / 101.96 * 6.02214e23 * 1e-24
    hand = 2.8179e-5 * n_per_a3 * 50.35
    row = next(p for p in refl_sld_presets() if p["name"] == "Sapphire")
    assert row["sldX"] == pytest.approx(hand, rel=0.01)
