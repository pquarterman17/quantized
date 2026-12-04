"""Number display formats: the custom pattern, thousands separators and percent.

The Python twin of the pattern part of ``frontend/src/lib/columnProps.ts`` (the worksheet's
number-format dialog) and of ``frontend/src/lib/tickFormats.ts`` (the axis popup's Number
format). One rule set, pinned from both sides by ``tests/fixtures/wire/number_formats.json``.

THE CUSTOM PATTERN is a small documented subset of Excel's number-format language, never
evaluated as code, parsed by one regular expression::

    [prefix] integer-part [. decimals] [E+0 | E+00 ...] [%] [suffix]

``integer part``: ``0`` s (zero-padded to that many digits), optionally led by ``#`` s;
``#,##0`` adds thousands separators. At least one ``0`` is required.
``decimals``: one or more ``0``: that many fixed decimal places.
``E+0``: scientific with that many exponent digits (at least), the sign always shown.
``%``: multiplies by 100 and appends ``%``.
``prefix`` / ``suffix``: any text without ``0`` or ``#``.

THE RULES the screen's ``toFixed`` / ``toExponential`` set, which Python's ``format`` does not
share and this module reproduces:

* a tie rounds AWAY from zero on the exact binary value (``(0.125).toFixed(2)`` is ``"0.13"``,
  ``(2.5).toFixed(0)`` is ``"3"``; Python's own rounds half to even);
* a magnitude of 1e21 or more is never written out in full: it reads in exponent form
  (``1.00e+21``), with the same decimals, and is neither zero-padded nor grouped;
* a value that rounds to zero loses its minus sign (``-0.001`` at 2 decimals is ``0.00``);
* a label is made from its VALUE (and the axis' tick spacing, for the decimals floor), never
  from its position among the ticks.

Pure: no matplotlib, no numpy.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from decimal import ROUND_HALF_UP, Context, Decimal

__all__ = [
    "ParsedPattern",
    "decimals_for_increment",
    "format_pattern",
    "group_thousands",
    "parse_number_pattern",
    "tick_number_text",
    "to_exponential",
    "to_fixed",
]

MAX_PATTERN = 40
MAX_DECIMALS = 17
_BIG = 1e21  # JavaScript's toFixed switches to exponent form here
_PATTERN = re.compile(r"([^0#]*)((?:#,)?#*0+)(?:\.(0+))?(?:E\+(0+))?(%?)([^0#]*)")
_CTX = Context(prec=120, rounding=ROUND_HALF_UP)


@dataclass(frozen=True)
class ParsedPattern:
    prefix: str
    suffix: str
    thousands: bool
    min_int: int
    decimals: int
    exp_digits: int
    percent: bool


def parse_number_pattern(pattern: str) -> ParsedPattern | str:
    """``pattern`` parsed, or the reason it cannot be (the worksheet dialog's wording)."""
    if not pattern:
        return "type a pattern, for example #,##0.00"
    if len(pattern) > MAX_PATTERN:
        return f"a pattern holds at most {MAX_PATTERN} characters"
    m = _PATTERN.fullmatch(pattern)
    if m is None:
        return (
            "not a pattern this sheet knows: use 0 and #, one dot, E+0 and % "
            "(for example #,##0.00 or 0.0E+00)"
        )
    decimals = len(m.group(3) or "")
    if decimals > MAX_DECIMALS:
        return f"at most {MAX_DECIMALS} decimal places"
    integer = m.group(2)
    return ParsedPattern(
        prefix=m.group(1),
        suffix=m.group(6),
        thousands=integer.startswith("#,"),
        min_int=integer.count("0"),
        decimals=decimals,
        exp_digits=len(m.group(4) or ""),
        percent=m.group(5) == "%",
    )


def decimals_for_increment(incr: float, max_decimals: int = 20) -> int:
    """The decimal places a fixed-decimal tick label needs so ticks ``incr`` apart never
    share a label (``lib/ticks.ts``'s ``decimalsForIncrement``)."""
    if not (incr > 0) or not math.isfinite(incr):
        return 0
    d = max(0, min(max_decimals, math.ceil(-math.log10(incr) - 1e-9)))
    tol = max(incr * 1e-6, 1e-15)
    while d < max_decimals and abs(float(f"{incr:.{d}f}") - incr) > tol:
        d += 1
    return d


def to_fixed(x: float, d: int) -> str:
    """``x.toFixed(d)`` for ``|x| < 1e21``: a tie rounds away from zero on the exact value."""
    q = Decimal(abs(x)).quantize(Decimal(1).scaleb(-d), rounding=ROUND_HALF_UP, context=_CTX)
    return f"{'-' if x < 0 else ''}{q:f}"


def to_exponential(x: float, d: int) -> str:
    """``x.toExponential(d)``: ``1.20e-3``, ``1.20e+3`` (no padding, the sign always shown)."""
    if x == 0:
        return f"{0:.{d}f}e+0"
    dec = Decimal(abs(x))
    e = dec.adjusted()
    step = Decimal(1).scaleb(-d)
    m = dec.scaleb(-e).quantize(step, rounding=ROUND_HALF_UP, context=_CTX)
    if m >= 10:  # 9.996 at 2 decimals: the mantissa carries into the next exponent
        e += 1
        m = dec.scaleb(-e).quantize(step, rounding=ROUND_HALF_UP, context=_CTX)
    return f"{'-' if x < 0 else ''}{m:f}e{'+' if e >= 0 else '-'}{abs(e)}"


def fixed_text(x: float, d: int) -> str:
    """Fixed notation, or the exponent form from 1e21 up (see the module doc)."""
    return to_exponential(x, min(d, 20)) if abs(x) >= _BIG else to_fixed(x, d)


def group_thousands(unsigned: str) -> str:
    """Commas in the integer digits of an unsigned fixed-notation string."""
    head, dot, frac = unsigned.partition(".")
    if not head.isdigit():
        return unsigned  # exponent form
    return re.sub(r"\B(?=(\d{3})+(?!\d))", ",", head) + dot + frac


def _unsigned(text: str) -> tuple[str, str]:
    return ("-", text[1:]) if text.startswith("-") else ("", text)


def format_pattern(v: float, p: ParsedPattern) -> str:
    """``v`` drawn in the parsed pattern ``p`` (the worksheet cell and the axis label alike)."""
    x = v * 100 if p.percent else v
    a = abs(x)
    neg = x < 0 and float(fixed_text(a, p.decimals)) != 0
    if p.exp_digits > 0:
        mant, _, e = to_exponential(a, p.decimals).partition("e")
        body = f"{mant}E{'-' if e.startswith('-') else '+'}{e.lstrip('+-').zfill(p.exp_digits)}"
    else:
        body = fixed_text(a, p.decimals)
        if a < _BIG:
            head, dot, frac = body.partition(".")
            body = head.rjust(p.min_int, "0") + dot + frac
            if p.thousands:
                body = group_thousands(body)
    return f"{'-' if neg else ''}{p.prefix}{body}{'%' if p.percent else ''}{p.suffix}"


def tick_number_text(
    x: float,
    incr: float,
    digits: int,
    *,
    thousands: bool = False,
    percent: bool = False,
    pattern: ParsedPattern | None = None,
) -> str:
    """One tick label of a ``fixed`` axis format with a thousands separator, percent or a
    pattern. ``incr`` is the axis' tick spacing: a decimal format never shows two different
    ticks with one label (its digits are floored at what the spacing needs; a PATTERN is
    exact, it is what the user typed). Blank for a value that is not a number."""
    if not math.isfinite(x):
        return ""
    if pattern is not None:
        return format_pattern(x, pattern)
    scale = 100.0 if percent else 1.0
    v = x * scale
    d = min(20, max(digits, decimals_for_increment(incr * scale)))
    sign, body = _unsigned(fixed_text(v, d))
    if sign and float(body) == 0:
        sign = ""
    if thousands:
        body = group_thousands(body)
    return f"{sign}{body}{'%' if percent else ''}"
