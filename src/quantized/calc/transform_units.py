"""Unit strings for the derivative/integral transforms of ``corrections``.

Pure calc layer. Split out of :mod:`quantized.calc.corrections` (module
ceiling) when that pipeline grew bound-uncertainty propagation; the bodies
are unchanged.
"""

from __future__ import annotations

import re
from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["derived_label", "derived_labels", "unit_product", "unit_quotient"]


def _split(unit: str) -> tuple[str, str]:
    """``(numerator, denominator)`` of a unit, read as ``unit_convert`` reads it: everything
    after the first ``/`` is denominator (``J/mol/K`` is J/(mol*K)). Text with a space or a
    bracket is left whole: its grouping is not ours to guess."""
    unit = re.sub(r"\s*/\s*", "/", unit)  # "emu / g" is emu/g
    head, slash, tail = unit.partition("/")
    if not slash or not tail or any(c in unit for c in " ()"):
        return unit, ""
    return ("" if head == "1" else head), tail.replace("/", "*")


def _join(numerator: str, denominator: str) -> str:
    if not denominator:
        return numerator
    return f"{numerator or '1'}/{denominator}"


def _cancel(denominator: str, numerator: str) -> tuple[str, str]:
    """Drop ``numerator`` against one equal factor of ``denominator``, if it has one."""
    if denominator == numerator:
        return "", ""
    factors = denominator.split("*")
    if numerator not in factors:
        return denominator, numerator
    factors.remove(numerator)
    return "*".join(factors), ""


def unit_product(left: str, right: str) -> str:
    """``emu/g`` x ``Oe`` is ``emu*Oe/g``. Plain concatenation read as emu/(g*Oe)."""
    left, right = left.strip(), right.strip()
    if not (left and right):
        return left or right
    (ln, ld), (rn, rd) = _split(left), _split(right)
    ld, rn = _cancel(ld, rn)  # AU/nm * nm = AU
    rd, ln = _cancel(rd, ln)
    return _join("*".join(u for u in (ln, rn) if u), "*".join(u for u in (ld, rd) if u))


def unit_quotient(numerator: str, denominator: str, power: int = 1) -> str:
    numerator, denominator = numerator.strip(), denominator.strip()
    if not denominator:
        return numerator
    # Reciprocal x units are common in spectroscopy. ``1/cm^-1`` is
    # dimensionally valid but visually ambiguous; express the first
    # derivative as ``cm`` (or ``V*cm``) instead. Higher powers retain an
    # explicit parenthesized denominator rather than the malformed
    # ``cm^-1^2``.
    if power == 1 and denominator.endswith("^-1"):
        return unit_product(numerator, denominator[:-3])
    if power == 1 and denominator.endswith("⁻¹"):
        return unit_product(numerator, denominator[:-2])
    # An x that is itself a fraction (mm/s, 1/nm) is inverted: V per mm/s is V*s/mm, where
    # "V/mm/s" read as V/(mm*s).
    den_num, den_den = _split(denominator)
    if den_den and "·" not in den_num + den_den:
        if power == 1:  # V per J/mol/K is V*mol*K/J
            return unit_product(numerator, _join(den_den, den_num))
        if not any(c in den_num + den_den for c in "*^²³⁻¹"):
            raised = f"{den_num}^{power}" if den_num else ""
            return unit_product(numerator, _join(f"{den_den}^{power}", raised))
    num, under = _split(numerator)
    if power == 1:  # V*s / s = V, and emu*Oe/g / Oe = emu/g
        if num == denominator and under:
            return _join("", under)
        if num.endswith(f"*{denominator}"):
            return _join(num[: -len(denominator) - 1], under)
    complex_denominator = any(token in denominator for token in ("/", "*", "^", "·"))
    den = (
        denominator
        if power == 1
        else f"({denominator})^{power}" if complex_denominator else f"{denominator}^{power}"
    )
    return f"{numerator}/{den}" if numerator else f"1/{den}"


_DERIVED = {
    "dY/dX": "d{y}/d{x}",
    "d²Y/dX²": "d²{y}/d{x}²",
    "∫Y dx": "∫{y} d{x}",
    "dlog/dlog": "dlog({y})/dlog({x})",
}


def derived_label(mode: str, y: str, x: str) -> str:
    """The name of a derivative or integral of channel ``y`` against X ``x``.

    dAbsorbance/dWavelength.
    ``y`` unchanged for another mode or a blank name (nothing to differentiate)."""
    y, x = y.strip(), x.strip() or "x"
    template = _DERIVED.get(mode)
    return template.format(y=y, x=x) if template and y else y


def derived_labels(
    mode: str, labels: Sequence[str], channels: Sequence[int], metadata: Mapping[str, Any]
) -> list[str]:
    """``labels`` with each of ``channels`` named by what ``mode`` made of it."""
    out = list(labels)
    if mode in _DERIVED:
        x = str(
            metadata.get("x_column_long") or metadata.get("x_column_name")
            or metadata.get("xLabel") or ""
        )
        for k in channels:
            out[k] = derived_label(mode, labels[k], x)
    return out
