"""Unit strings for the derivative/integral transforms of ``corrections``.

Pure calc layer. Split out of :mod:`quantized.calc.corrections` (module
ceiling) when that pipeline grew bound-uncertainty propagation; the bodies
are unchanged.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

__all__ = ["derived_label", "derived_labels", "unit_product", "unit_quotient"]


def _cancelled(num: str, den: str, other: str) -> str | None:
    """``num`` when ``num/den`` times ``other`` is just ``num`` (``other`` is ``den``): V/s * s = V."""
    return num if other == den else None


def unit_product(left: str, right: str) -> str:
    left, right = left.strip(), right.strip()
    for a, b in ((left, right), (right, left)):  # AU/nm * nm = AU, not "AU/nm*nm"
        head, slash, tail = a.partition("/")
        if slash and head and tail and not any(t in tail for t in ("/", "*", "(", "^", "·")):
            if (kept := _cancelled(head, tail, b)) is not None:
                return kept
    if left and right:
        return f"{left}*{right}"
    return left or right


def unit_quotient(numerator: str, denominator: str, power: int = 1) -> str:
    numerator, denominator = numerator.strip(), denominator.strip()
    if not denominator:
        return numerator
    if power == 1 and numerator.endswith(f"*{denominator}") and "/" not in numerator:
        return numerator[: -len(denominator) - 1]  # V*s / s = V
    # Reciprocal x units are common in spectroscopy. ``1/cm^-1`` is
    # dimensionally valid but visually ambiguous; express the first
    # derivative as ``cm`` (or ``V*cm``) instead. Higher powers retain an
    # explicit parenthesized denominator rather than the malformed
    # ``cm^-1^2``.
    if power == 1 and denominator.endswith("^-1"):
        return unit_product(numerator, denominator[:-3])
    if power == 1 and denominator.endswith("⁻¹"):
        return unit_product(numerator, denominator[:-2])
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
    """The name of a derivative or integral of channel ``y`` against X ``x``: dAbsorbance/dWavelength.
    ``y`` unchanged for another mode or a blank name (nothing to differentiate)."""
    y, x = y.strip(), x.strip() or "x"
    template = _DERIVED.get(mode)
    return template.format(y=y, x=x) if template and y else y


def derived_labels(
    mode: str, labels: Sequence[str], channels: Sequence[int], metadata: Mapping[str, Any]
) -> list[str]:
    """``labels`` with each of ``channels`` named by what ``mode`` made of it (dAbsorbance/dWavelength)."""
    out = list(labels)
    if mode in _DERIVED:
        x = str(metadata.get("x_column_long") or metadata.get("x_column_name") or metadata.get("xLabel") or "")
        for k in channels:
            out[k] = derived_label(mode, labels[k], x)
    return out
