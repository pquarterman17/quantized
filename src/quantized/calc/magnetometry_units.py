"""Unit factors used by :mod:`quantized.calc.magnetometry`.

Kept separate from the numerical loop analysis so adding supported units does
not push the main scientific module against the repository's file-size guard.
"""

from __future__ import annotations

import math

from .magnetometry_unit_names import RAW_MOMENT_TO_EMU, canonical_unit

# Oe per one of each field unit. 1 G = 1 Oe numerically (the CGS convention every magnetometer
# uses for the applied field); 1 T = 1e4 G; 1 A/m = 4 pi / 1e3 Oe.
FIELD_TO_OE: dict[str, float] = {
    "Oe": 1.0, "kOe": 1e3, "G": 1.0, "kG": 1e3,
    "µT": 1e-2, "mT": 10.0, "T": 1e4,
    "A/m": 4 * math.pi / 1e3, "kA/m": 4 * math.pi,
}
# Spellings -> canonical. Case carries meaning (``mT`` is milli, ``MT`` mega; ``kG`` kilogauss
# but ``kg`` a kilogram, ``g`` a gram), so only the spellings below are known; anything else is
# refused rather than guessed.
_FIELD_SPELLINGS = {
    "Oe": "Oe", "oe": "Oe", "OE": "Oe", "kOe": "kOe", "koe": "kOe", "KOe": "kOe",
    "G": "G", "gauss": "G", "Gauss": "G", "kG": "kG", "kgauss": "kG", "kGauss": "kG",
    "T": "T", "tesla": "T", "Tesla": "T", "mT": "mT", "uT": "µT", "µT": "µT", "μT": "µT",
    "A/m": "A/m", "Am-1": "A/m", "A m-1": "A/m", "A m^-1": "A/m", "A/M": "A/m",
    "kA/m": "kA/m", "kAm-1": "kA/m", "kA m-1": "kA/m", "kA m^-1": "kA/m",
}


def canonical_field_unit(unit: str) -> str:
    """The canonical spelling of a known field unit, else the unit as typed (stripped)."""
    u = unit.strip()
    return _FIELD_SPELLINGS.get(u, u)


def is_known_field_unit(unit: str) -> bool:
    return canonical_field_unit(unit) in FIELD_TO_OE


def field_factor(from_u: str, to_u: str) -> tuple[float, bool, str]:
    if from_u == to_u:
        return 1.0, True, ""
    src, dst = canonical_field_unit(from_u), canonical_field_unit(to_u)
    if src not in FIELD_TO_OE:
        return 1.0, False, f'Unknown source field unit "{from_u}"'
    if dst not in FIELD_TO_OE:
        return 1.0, False, f'Unknown target field unit "{to_u}"'
    return FIELD_TO_OE[src] / FIELD_TO_OE[dst], True, ""


def moment_factor(
    from_u: str, to_u: str, mass_g: float, vol_cm3: float
) -> tuple[float, bool, str]:
    from_u, to_u = canonical_unit(from_u), canonical_unit(to_u)
    if from_u == to_u:
        return 1.0, True, ""
    if from_u not in RAW_MOMENT_TO_EMU:
        msg = f'Moment conversions from "{from_u}" are not yet supported (only from a raw moment)'
        return 1.0, False, msg
    to_emu = RAW_MOMENT_TO_EMU[from_u]  # emu per one of the source unit
    if to_u in RAW_MOMENT_TO_EMU:
        return to_emu / RAW_MOMENT_TO_EMU[to_u], True, ""
    if to_u == "emu/g":
        if mass_g <= 0:
            return 1.0, False, "Cannot convert moment to emu/g: sample mass is 0."
        return to_emu / mass_g, True, ""
    if to_u in ("emu/cm³", "A/m", "kA/m"):
        if vol_cm3 <= 0:
            return 1.0, False, f"Cannot convert moment to {to_u}: sample volume is 0."
        return to_emu * (1000.0 if to_u == "A/m" else 1.0) / vol_cm3, True, ""
    return 1.0, False, f'Unknown target moment unit "{to_u}"'
