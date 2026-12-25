"""The wrappers a formatted spreadsheet cell puts around a number.

``$1,000.5``, ``EUR 7.5``, ``12%``, ``(1,234)``, ``<U+2212>3.2``: each has ONE meaning, so a
column of them is read as numbers. The worksheet paste reads the same forms
(``frontend/src/lib/pasteNumber.ts``); a percent is a FRACTION in both (``12%`` is
``0.12``, the worksheet's own Percent format shows value x 100).

Pure layer: strings in, a tuple out. No fastapi/pydantic imports.
"""

from __future__ import annotations

import re
from typing import NamedTuple

__all__ = ["Unwrapped", "unwrap"]

_CURRENCY = "$\u20ac\u00a3\u00a5\u20b9\u20a9"
_LEAD = re.compile(rf"^([+-]?)\s?([{_CURRENCY}])\s?(.+)$")
_TRAIL = re.compile(rf"^(.+?)\s?([{_CURRENCY}])$")


class Unwrapped(NamedTuple):
    """``core`` is the number text with its sign removed; the rest says what was peeled off."""

    core: str
    negative: bool
    percent: bool
    symbol: str
    accounting: bool


def _in_parens(text: str) -> str | None:
    r"""What ``^\(\s*(.+?)\s*\)$`` captures in a stripped ``text``, in linear time."""
    if len(text) < 3 or text[0] != "(" or text[-1] != ")":
        return None
    inner = text[1:-1]
    core = inner.strip()
    if core:
        return None if "\n" in core else core
    return inner.replace("\n", "")[-1:] or None  # only blanks: the last one is kept


def unwrap(cell: str) -> Unwrapped:
    """Peel a Unicode minus, accounting parentheses, one percent sign and one currency symbol."""
    text = cell.strip().replace("\u2212", "-")
    accounting = False
    percent = False
    symbol = ""
    inner = _in_parens(text)
    if inner is not None:
        text, accounting = inner, True
    if text.endswith("%"):
        text, percent = text[:-1].rstrip(), True
    lead, trail = _LEAD.match(text), None
    if lead:
        text, symbol = lead.group(1) + lead.group(3), lead.group(2)
    else:
        trail = _TRAIL.match(text)
        if trail:
            text, symbol = trail.group(1), trail.group(2)
    negative = text.startswith("-")
    if text[:1] in "+-":
        text = text[1:]
    return Unwrapped(text, negative != accounting, percent, symbol, accounting)
