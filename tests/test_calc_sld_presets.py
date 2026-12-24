"""The material table agrees with its own formula and density.

The table was ported from MATLAB with several values that do not follow from
the row's formula and mass density (Al2O3 X-ray SLD 27 % low, Si3N4 neutron
SLD half, TiN neutron SLD of the wrong sign, Au/Pt/Cu absorption 15-60 times
too small, every other absorption 0). Each value is checked against
``calc.sld_formula`` (periodictable, the NCNR calculator's engine).
"""

from __future__ import annotations

import pytest

from quantized.calc.sld import refl_sld_presets
from quantized.calc.sld_formula import sld_from_formula

# Rows whose "formula" field is a trade abbreviation, not a chemical formula.
_REAL_FORMULA = {"Polystyrene": "C8H8", "PMMA": "C5H8O2", "Polyethylene": "C2H4"}
# Composition-dependent glass: no single formula to check against.
_SKIP = {"Air / Vacuum", "Glass (borosilicate)"}
_ROWS = [p for p in refl_sld_presets() if p["name"] not in _SKIP]


@pytest.mark.parametrize("row", _ROWS, ids=[p["name"] for p in _ROWS])
def test_preset_follows_from_formula_and_density(row: dict[str, object]) -> None:
    name = str(row["name"])
    ref = sld_from_formula(_REAL_FORMULA.get(name, str(row["formula"])), float(row["density"]))
    want = {
        "sldX": ref["xray"]["sld_real"],
        "sldN": ref["neutron"]["sld_real"],
        "sldImag": ref["xray"]["sld_imag"],
    }
    for key, value in want.items():
        assert float(row[key]) == pytest.approx(value * 1e-6, rel=0.02), f"{name} {key}"


def test_sapphire_x_ray_sld_by_hand() -> None:
    # r_e * N * (Z + f'), N = 3.97 / 101.96 * N_A per cm^3, electrons 50 plus ~0.35 of f'.
    n_per_a3 = 3.97 / 101.96 * 6.02214e23 * 1e-24
    hand = 2.8179e-5 * n_per_a3 * 50.35
    row = next(p for p in refl_sld_presets() if p["name"] == "Sapphire")
    assert row["sldX"] == pytest.approx(hand, rel=0.01)
