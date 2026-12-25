"""Function plots of an ``.opju`` layer: a curve drawn from a formula, not a worksheet (F-1667).

Origin keeps a function plot (``y = 0.9*x``) as a dataset of its own, ``F<n>``, among the columns.
Its header (``opju_blocks``) and the bytes after it say everything the curve needs:

* the point count at ``0x21``;
* the first X and the X step at ``0x25`` and ``0x2D`` (doubles). Both hold Origin's missing value
  where the function follows the layer: it is then drawn over the layer's X range, end to end,
  the points evenly spread on the axis (on a log10 axis: at one ratio);
* the formula, a NUL-terminated text right after the header.

A plot names it by dataset id like a column: the id is the 1-based place of its header among ALL
dataset headers (``opju_ordinal_ids``), which the project's recorded ids prove per file.

Origin read-back of every function plot of the corpus (41 with points, 4 projects): the name, the
point count and both end points equal the ones read here; one whose formula names no ``x`` has no
point and is not drawn. A formula this reader does not take the way Origin does is left out and
said (``function_not_read``), never guessed: other names than ``x`` and :data:`_NAMES`, a sign
before a power, ``%`` / ``//``, a follow-the-layer function on an axis neither linear nor log10.
"""

from __future__ import annotations

import math
import re
import struct
from collections.abc import Mapping
from itertools import count
from typing import Any, NamedTuple

from quantized.calc.axis_expr import compile_expr
from quantized.io.origin_project.opju_blocks import HEADER_LEN, find_headers, rle_expand
from quantized.io.origin_project.opju_memo import last_call

__all__ = [
    "FUNCTION_BOOK",
    "FUNCTION_NOT_READ",
    "FunctionPlot",
    "XRange",
    "bind_functions",
    "function_plots",
]

FUNCTION_BOOK = "\x00function"  # the book a function plot has while the layer is read
FUNCTION_NOT_READ = "function_not_read"

_NAME = re.compile(r"F\d+")
_TEXT = re.compile(rb"(?:\x18\x18\x00{7}\x22{16}\x0a|\x00)\x05\x01([\x20-\x7e]+)\x00")
# as Origin reads them: ln is natural and log10 is base 10 (its bare log is base 10: not taken)
_NAMES = frozenset({"x", "pi", "sqrt", "abs", "exp", "ln", "log10"})
_SIGNED_POWER = re.compile(
    r"(?:^|[-+*/^(,])\s*[-+]\s*(?:\([^^]*\)|[A-Za-z_]\w*(?:\([^^]*\))?|[\d.]+)\s*(?:\^|\*\*)"
)
_MISSING = 1e-250  # Origin's missing value is a tiny negative number
_MAX_POINTS = 5000


XRange = tuple[float, float, bool]  # a layer's X limits, and whether the axis is log10


class FunctionPlot(NamedTuple):
    """One stored function: ``first`` / ``step`` are ``None`` when it follows the layer's X."""

    name: str
    formula: str
    points: int
    first: float | None
    step: float | None


def _stored(raw: bytes, name: str, formula: str) -> FunctionPlot:
    first, step = struct.unpack_from("<2d", raw, 0x25)
    follows = -_MISSING < first < 0 and -_MISSING < step < 0
    return FunctionPlot(
        name,
        formula,
        struct.unpack_from("<I", raw, 0x21)[0],
        None if follows else first,
        None if follows else step,
    )


@last_call
def function_plots(b: bytes) -> dict[int, FunctionPlot]:
    """``{dataset id: function}`` for every function of ``b``; the caller proves the ids."""
    out = {}
    for cid, h in enumerate(find_headers(b), 1):
        text = _TEXT.match(b, h.end) if _NAME.fullmatch(h.name) else None
        if text is None:
            continue
        tokens = h.start + (3 if b[h.start + 1] & 0x80 else 2)
        raw = rle_expand(b, tokens, h.end - tokens, HEADER_LEN)
        if raw is not None and len(raw) == HEADER_LEN:
            out[cid] = _stored(raw, h.name, text.group(1).decode("ascii").strip())
    return out


def _x_values(fn: FunctionPlot, x_range: XRange | None) -> list[float] | None:
    if fn.first is not None and fn.step is not None:
        if not (math.isfinite(fn.first) and math.isfinite(fn.step)) or fn.step == 0:
            return None
        return [fn.first + i * fn.step for i in range(fn.points)]
    if x_range is None:
        return None
    lo, hi, log = x_range
    if lo == hi or (log and min(lo, hi) <= 0):
        return None
    last = fn.points - 1
    if log:
        return [lo * (hi / lo) ** (i / last) for i in range(fn.points)]
    return [lo + (hi - lo) * i / last for i in range(fn.points)]


def _points(fn: FunctionPlot, x_range: XRange | None) -> dict[str, Any] | None:
    """The drawn points of ``fn``; ``None`` when it is not read as Origin draws it."""
    text = fn.formula
    names = set(re.findall(r"(?<![\w.])[A-Za-z_]\w*", text))
    if "x" not in names and re.search(r"[A-Za-z_]", re.sub(r"\d[eE][-+]?\d", "", text)):
        return None
    if names - _NAMES or "%" in text or "//" in text or _SIGNED_POWER.search(text):
        return None
    if not 2 <= fn.points <= _MAX_POINTS:
        return None
    x = _x_values(fn, x_range)
    if x is None:
        return None
    try:
        f = compile_expr(text)
    except ValueError:
        return None
    y = [f(v) for v in x]
    if not any(math.isfinite(v) for v in y):
        return None
    return {"formula": text, "x": x, "y": [v if math.isfinite(v) else None for v in y]}


def bind_functions(
    curves: list[dict[str, Any]],
    omitted: list[tuple[int, dict[str, str]]],
    functions: Mapping[int, FunctionPlot],
    x_range: XRange | None,
) -> list[dict[str, Any]]:
    """``curves`` with every function plot given its points (``function``) in place of a book; one
    that is not read moves to ``omitted``, whose first member is the place in the reader's whole
    list, the curves already left out included. ``x_range``: the layer's X limits and whether its
    X axis is log10; ``None`` for another scale."""
    by_name = {f.name: f for f in functions.values()}
    left = {i for i, _ in omitted}
    places = (i for i in count() if i not in left)
    out = []
    for c, i in zip(curves, places, strict=False):  # places never end
        if c.get("book") != FUNCTION_BOOK:
            out.append(c)
            continue
        fn = by_name[str(c["y"])]
        drawn = _points(fn, x_range)
        if drawn is None:
            omitted.append((i, _said(fn.name, fn.formula, FUNCTION_NOT_READ)))
        else:
            out.append({**c, "book": "", "x": "", "function": drawn})
    for at, (n, note) in enumerate(omitted):  # one hidden in Origin, say
        if note.get("book") == FUNCTION_BOOK:
            fn = by_name[note["y"]]
            omitted[at] = (n, {**note, **_said(fn.name, fn.formula, note["reason"])})
    return out


def _said(name: str, formula: str, reason: str) -> dict[str, str]:
    return {"book": "", "x": "", "y": name, "recorded": formula, "reason": reason}
