"""Reading a SIMS value unit as a volume concentration, in one place.

A depth profile is a dose only when its values are atoms per volume. Every
usual spelling is read here: ``atoms/cc``, ``at/cc``, ``atoms/cm3``,
``atoms/cm^3``, ``atoms/cm³``, ``at.cm-3``, ``cm-3``, ``cm^-3``, ``1/cm3``,
``/cm3``, and the SI ``atoms/m3`` (converted), in any case. Counts, c/s and
atomic percent are not a concentration and give None.
"""

from __future__ import annotations

import re

__all__ = ["areal_dose_unit", "volume_concentration"]

_CONC = re.compile(
    r"^(?:(?P<num>[a-z][a-z.]*|1)(?!m))?"
    r"(?:/(?:(?P<u>cm|m)(?:\^|\*\*)?\(?3\)?|(?P<cc>cc))"
    r"|[.·*]?(?P<v>cm|m)(?:\^|\*\*)?\(?-3\)?)$",
    re.IGNORECASE,
)


def volume_concentration(value_unit: str) -> tuple[str, float] | None:
    """(count word, factor to atoms per cm^3) of a volume-concentration unit,
    or None when ``value_unit`` is not one. The word is ``""`` for ``cm-3``."""
    s = value_unit
    for old, new in (("³", "3"), ("⁻", "-"), ("−", "-"), ("–", "-")):
        s = s.replace(old, new)
    s = re.sub(r"\s+", "", s)
    m = _CONC.match(s)
    if m is None:
        return None
    num = (m.group("num") or "").rstrip(".")
    if num == "1":
        num = ""
    factor = 1e-6 if (m.group("u") or m.group("v") or "").lower() == "m" else 1.0
    return num, factor


def areal_dose_unit(value_unit: str) -> str | None:
    """The areal-dose unit a volume-concentration unit integrates to over
    depth (``"atoms/cm3"`` -> ``"atoms/cm^2"``, ``"cm-3"`` -> ``"cm^-2"``), or
    None when ``value_unit`` is not a volume concentration."""
    c = volume_concentration(value_unit)
    if c is None:
        return None
    return f"{c[0]}/cm^2" if c[0] else "cm^-2"
