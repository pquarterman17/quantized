"""The data labels of an imported Origin column / bar plot, in an export (F-1270).

The export half of ``frontend/src/lib/barValueOrigin.ts``;
``tests/fixtures/wire/bar_value_origin.json`` pins the text and the placement rule on both
sides. Origin's look is carried by the series style's
``bar_value_origin = {position, ratio, dx, dy, percent}`` (decoded by
``io/origin_project/opju_data_labels.py``, F-1250 to F-1254):

* ``position`` -- ``"outside"`` (the text starts ``GAP_EM`` of its size beyond the end of the
  bar, so it never touches the bar or its outline) or ``"centre"`` (centred on the bar);
* ``ratio`` -- the label's size over Origin's tick-number size (clamped, ``figure_origin_text``):
  the size drawn is that share of the figure's tick label size, whatever the page or the width;
* ``dx`` / ``dy`` -- Origin's ``Label/XOffset`` / ``YOffset``: one unit is 0.0133 of the label's
  font size. On a column ``dx`` moves the text to the right and ``dy`` along the bar (up on a
  positive one); on a horizontal bar ``dx`` moves it along the bar (right on a positive one, left
  on a negative one) and ``dy`` up. A ``dy`` on a NEGATIVE column was never measured, so that
  label is left out;
* ``percent`` -- Origin's ``#%`` format: the value times 100, no decimals, a percent sign.

Text of the automatic format (Origin's general number text, proven by specimens): zero is ``0``;
a value under 0.001 or from 10 million up is scientific (``1.23456E-4``, ``1E7``: the mantissa has
at most 5 decimals, the exponent no sign when positive); every other value has at most 5
decimals, trailing zeros dropped. A minus sign, in the mantissa and the exponent, is the true
minus (U+2212) as Origin writes it.

A label that would touch another label or leave the plot area is left out (the app never draws
text over text: an owner rule; Origin lets them overlap). Pure layer.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from quantized.calc.figure_origin_text import RATIO_MAX, RATIO_MIN

__all__ = [
    "GAP_EM",
    "OFFSET_EM",
    "OriginLook",
    "bar_direction",
    "label_shift",
    "number_text",
    "percent_text",
    "read_origin_look",
    "text_alignment",
    "value_text",
]

OFFSET_EM = 0.0133
#: Clear space between a bar's end and an outside label, in label sizes (``barValueOrigin.GAP_EM``):
#: half a digit: Origin leaves about 0.1 em between the outline and the first digit (TEA Graph13
#: crops) before the digit's side bearing; the app's thinner outline needs more to never touch.
GAP_EM = 0.3
MINUS = "−"
_MAX_UNITS = 1000.0
_POSITIONS = ("outside", "centre")


@dataclass(frozen=True)
class OriginLook:
    position: str
    ratio: float
    dx: float
    dy: float
    percent: bool


def _num(v: Any, lo: float, hi: float) -> bool:
    ok = isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
    return bool(ok) and lo <= v <= hi


def read_origin_look(raw: Any) -> OriginLook | None:
    """The validated Origin look of a series style's ``bar_value_origin``, or ``None``."""
    if not isinstance(raw, Mapping) or raw.get("position") not in _POSITIONS:
        return None
    ratio, dx, dy = raw.get("ratio"), raw.get("dx", 0), raw.get("dy", 0)
    ok = _num(ratio, RATIO_MIN, RATIO_MAX) and _num(dx, 0, _MAX_UNITS) and _num(dy, 0, _MAX_UNITS)
    if not ok:
        return None
    return OriginLook(
        str(raw["position"]), float(ratio or 0), float(dx), float(dy), raw.get("percent") is True
    )


def _quantize(v: Decimal, places: int) -> Decimal:
    return v.quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)


def _trim(text: str) -> str:
    return text.rstrip("0").rstrip(".") if "." in text else text


def number_text(v: float) -> str:
    """Origin's general number text (the module docstring); the canvas' ``originNumberText``."""
    if v == 0 or not math.isfinite(v):
        return "0"
    sign = MINUS if v < 0 else ""
    a = Decimal(abs(v))
    if Decimal("0.001") <= a < Decimal("1e7"):
        return sign + _trim(f"{_quantize(a, 5):f}")
    exp = a.adjusted()
    mant = _quantize(a.scaleb(-exp), 5)
    if mant >= 10:
        exp += 1
        mant = _quantize(a.scaleb(-exp), 5)
    return f"{sign}{_trim(f'{mant:f}')}E{MINUS if exp < 0 else ''}{abs(exp)}"


def percent_text(v: float) -> str:
    """Origin's ``#%``: the value times 100, no decimals, then ``%`` (``-0.16`` reads ``-16%``)."""
    if not math.isfinite(v):
        return "0%"
    pct = Decimal(f"{abs(v) * 100:.12g}").quantize(Decimal(1), rounding=ROUND_HALF_UP)
    return f"{MINUS if v < 0 and pct else ''}{pct:f}%"


def value_text(v: float, look: OriginLook) -> str:
    return percent_text(v) if look.percent else number_text(v)


def label_shift(
    look: OriginLook, size_pt: float, value: float, turned: bool
) -> tuple[float, float] | None:
    """``(right, up)`` in points of the label's offset, or ``None`` (a label left out: a ``dy`` on a
    negative column). ``turned`` is a horizontal bar."""
    unit = OFFSET_EM * size_pt
    sign = -1.0 if value < 0 else 1.0
    if turned:
        return sign * look.dx * unit, look.dy * unit
    if look.dy and sign < 0:
        return None
    return look.dx * unit, look.dy * unit


def bar_direction(patch: Any, turned: bool) -> int:
    """+1 when the bar's end (its value) lies up or right of its base, -1 down or left."""
    height = patch.get_width() if turned else patch.get_height()
    return -1 if height < 0 else 1


def text_alignment(side: int, turned: bool, turn: bool) -> tuple[str, str]:
    """``(ha, va)`` of a label extending ``side`` (+1 up or right, -1 down or left, 0 centred)."""
    if not turned and not turn:  # a vertical bar, level text: along it is the text height
        return "center", {1: "bottom", -1: "top", 0: "center"}[side]
    if not turned and turn:  # turned text runs up the bar: its width is the extent along it
        return {1: "left", -1: "right", 0: "center"}[side], "center"
    if turned and not turn:  # a horizontal bar, level text
        return {1: "left", -1: "right", 0: "center"}[side], "center"
    return "center", {1: "top", -1: "bottom", 0: "center"}[side]  # a horizontal bar, text turned up
