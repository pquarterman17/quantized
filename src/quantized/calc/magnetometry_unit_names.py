"""The one place a moment / magnetization unit SPELLING becomes a unit.

Pure calc layer, no imports from the rest of ``calc``. Every Magnetometry tool
(Units, Internal field, Compare, Derived and the routes behind them) reads a
unit through :func:`canonical_unit`, so "emu/cm3", "emu/cc", "emu cm-3" and
"emu/cm³" are one unit everywhere, and a spelling nobody knows is refused with
its own message instead of being mistaken for something else.

Case carries meaning where an SI prefix is involved: ``mA·m²`` is a milli-ampere
metre squared (1e-3 A·m²), ``MA·m²`` a mega-ampere one (1e6 A·m²); ``mA`` and ``MA``
never match each other, and a lower-case ``ma`` is not a unit at all. ``emu`` is
the only name accepted in any case (``EMU``, ``Emu``) because it has no capital
meaning.

Each unit maps to ``(basis, per_emu)``: ``per_emu`` is the value of ONE emu per
one canonical divisor unit (none / g / cm³ / cm²) in that unit. The derivations
(1 emu = 1e-3 A·m² exactly) are in ``magnetometry_normalization``.
"""

from __future__ import annotations

__all__ = [
    "BASIS_OF",
    "PER_EMU",
    "RAW_MOMENT_TO_EMU",
    "canonical_unit",
    "is_known_unit",
    "known_units",
]

_MICRO = "µ"  # U+00B5, the canonical spelling of micro

#: SI prefix letters accepted on a raw moment or a magnetization, with their power of ten.
_EXP = {"": 0, "n": -9, "u": -6, "m": -3, "k": 3, "M": 6}


def _pretty(prefix: str) -> str:
    return _MICRO if prefix == "u" else prefix


def _pow10(exponent: int) -> float:
    """``10**exponent`` as the float a literal ``1e<exponent>`` gives (no 1/x rounding)."""
    return float(f"1e{exponent}")


# canonical unit -> (basis, per_emu)
PER_EMU: dict[str, tuple[str, float]] = {}
# squashed spelling -> canonical unit
_SPELLINGS: dict[str, str] = {}
#: The unit as a SOURCE of a normalization: emu per one of it (raw moments only).
RAW_MOMENT_TO_EMU: dict[str, float] = {}


def _add(canonical: str, basis: str, per_emu: float, *spellings: str) -> None:
    PER_EMU[canonical] = (basis, per_emu)
    for s in (canonical, *spellings):
        _SPELLINGS[_squash(s)] = canonical


def _squash(unit: str) -> str:
    """Drop the typography that does not change a unit: spaces, ``^``, braces, the
    multiplication dot / star, and map micro and superscripts to plain characters.
    The ``/`` and every ``-`` stay: ``emu/cm3`` and ``emu cm-3`` are the same unit,
    ``emu/cm-3`` is not."""
    out = unit.strip()
    for a, b in (("µ", "u"), ("μ", "u"), ("²", "2"), ("³", "3"), ("⁻", "-"), ("¹", "1")):
        out = out.replace(a, b)
    return "".join(ch for ch in out if ch not in " ^{}*·•×._\t")


# --- raw moments -----------------------------------------------------------------------
# 1 emu = 1e-3 A·m² exactly: 1 emu = 1 mA·m². A prefix 10^e makes the unit 10^e times larger,
# so one emu is 10^-e of it, and one of it is 10^e emu.
for _p, _e in _EXP.items():
    _emu = f"{_pretty(_p)}emu"
    _caps = [_emu.replace("emu", "EMU"), _emu.replace("emu", "Emu")] if _p == "" else []
    _add(_emu, "none", _pow10(-_e), *_caps)
    RAW_MOMENT_TO_EMU[_emu] = _pow10(_e)
    _am2 = f"{_pretty(_p)}A·m²"
    _alias = ["J/T", "JT-1"] if _p == "" else []
    _add(
        _am2, "none", _pow10(-3 - _e),
        f"{_p}Am2", f"{_p}A m^2", f"{_p}A*m^2", f"{_p}A.m2", f"{_p}A m2", f"{_p}Am²", *_alias,
    )
    RAW_MOMENT_TO_EMU[_am2] = _pow10(_e + 3)
# --- per mass -----------------------------------------------------------------------------
_add("emu/g", "mass", 1.0, "emug-1", "emu g-1", "emu/gram", "EMU/g")
_add("A·m²/kg", "mass", 1.0, "Am2/kg", "Am2kg-1", "A m^2/kg", "A m^2 kg^-1", "J/T/kg", "JT-1kg-1")
# --- per volume ---------------------------------------------------------------------------
_add(
    "emu/cm³", "volume", 1.0,
    "emu/cm3", "emu/cm^3", "emu/cc", "emu cm-3", "emu cm^-3", "emu/cm**3", "EMU/cc", "EMU/cm3",
)
for _p in ("", "m", "k", "M"):
    # 1 emu/cm³ = 1e3 A/m, so one emu/cm³ is 10^(3-e) of the prefixed unit.
    _add(f"{_p}A/m", "volume", _pow10(3 - _EXP[_p]), f"{_p}Am-1", f"{_p}A m^-1", f"{_p}A m-1")
# --- per area -----------------------------------------------------------------------------
_add("emu/cm²", "area", 1.0, "emu/cm2", "emu/cm^2", "emu cm-2", "emu cm^-2")
_add("A·m²/m²", "area", 10.0, "Am2/m2", "A m^2/m^2")

#: Which basis a canonical unit belongs to.
BASIS_OF: dict[str, str] = {u: v[0] for u, v in PER_EMU.items()}


def canonical_unit(unit: str) -> str:
    """The canonical spelling of a known moment / magnetization unit, else the unit
    as typed (stripped). ``is_known_unit`` tells the two apart."""
    return _SPELLINGS.get(_squash(unit), unit.strip())


def is_known_unit(unit: str) -> bool:
    return canonical_unit(unit) in PER_EMU


def known_units() -> list[str]:
    """Every canonical unit, for a message that says what is accepted."""
    return list(PER_EMU)
