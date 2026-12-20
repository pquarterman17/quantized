"""Units of a force curve's two axes: what each column measures and how to
turn it into nm, volts or newtons. Pure calc layer.

A Z column and a deflection column arrive with the unit string the file gave
them. Reading it is the only place the tool decides what a number means, so it
is strict: a unit it does not know is ``unknown`` and nothing is converted,
rather than guessed (a deflection guessed as volts turns into a made-up force).
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

__all__ = ["Axis", "parse_axis_unit"]

Kind = Literal["length", "volts", "force", "unknown"]

# length -> nm
_LENGTH = {
    "m": 1e9,
    "mm": 1e6,
    "um": 1e3,
    "nm": 1.0,
    "pm": 1e-3,
    "a": 0.1,
    "ang": 0.1,
    "angstrom": 0.1,
}
_VOLTS = {"v": 1.0, "mv": 1e-3, "uv": 1e-6}
# force -> N
_FORCE = {"n": 1.0, "mn": 1e-3, "un": 1e-6, "nn": 1e-9, "pn": 1e-12}


@dataclass(frozen=True)
class Axis:
    """``kind`` and the factor to nm (length), V (volts) or N (force)."""

    kind: Kind
    to_base: float
    unit: str


def parse_axis_unit(unit: str) -> Axis:
    """Read a unit string such as ``nm``, ``µm``, ``Å``, ``V``, ``mV``, ``nN``."""
    raw = (unit or "").strip()
    key = re.sub(r"[\[\]() ]", "", raw)
    key = (
        key.replace("\u00b5", "u")
        .replace("\u03bc", "u")
        .replace("\u00c5", "A")
        .replace("\u212b", "A")
        .lower()
    )
    if key in _LENGTH:
        return Axis("length", _LENGTH[key], raw)
    if key in _VOLTS:
        return Axis("volts", _VOLTS[key], raw)
    if key in _FORCE:
        return Axis("force", _FORCE[key], raw)
    return Axis("unknown", 1.0, raw)
