"""Moment / magnetization unit families, shared by the derived-quantity and
series-comparison modules so they cannot disagree about what a unit is.

Built on :mod:`magnetometry_normalization` (``BASIS_OUTPUT_UNITS`` and
``OUTPUT_PER_EMU``); nothing here is a new physical factor.
"""

from __future__ import annotations

from .magnetometry_unit_names import BASIS_OF, canonical_unit

__all__ = ["FAMILY_NAME", "canonical_unit", "unit_family"]

FAMILY_NAME = {
    "none": "total moment", "mass": "per mass", "volume": "per volume", "area": "per area",
}


def unit_family(unit: str) -> str | None:
    """"none" | "mass" | "volume" | "area" for a known unit, else ``None``."""
    return BASIS_OF.get(canonical_unit(unit))
