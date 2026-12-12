"""An X span written as one length-headed block of raw doubles (F-990).

A fit page's layer record (``FitLine<N>`` of an ``_SEPD`` attachment, F-583) opens its X span with
``89 <n>`` and then ``n`` bytes that are the span's values as plain little-endian float64::

    89 10  <from f64> <to f64>              83 02 14 40   step 5.0 as a tagged compact (n = 16)
    89 18  <from f64> <to f64> <step f64>                 the step inside the block (n = 24)
    89 11 / 89 19                           the same, one small trailing int (``01`` to ``0f``)

The older readers (``opju_axis_real_form``) know such a lead only as a two-byte flag and then
demand the values as tagged or run-length tokens, and a raw double never passes them where its low
byte falls in the tag range (``0x85`` for 21.52), so these records read as no record at all. The
block is delimited by its own length, so nothing is split or guessed: the ``n`` bytes are doubles
or the record is refused, and the rest of the span (the step of the ``n = 16`` form) is exactly one
value token.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import math
import struct
from collections.abc import Callable

__all__ = ["x_block"]

_TAG = 0x89
_SIZES = {16: 2, 17: 2, 24: 3, 25: 3}  # block length -> raw doubles in it (the rest: a trailer)


def _doubles(chunk: bytes) -> list[float] | None:
    values = [struct.unpack("<d", chunk[i : i + 8])[0] for i in range(0, len(chunk) // 8 * 8, 8)]
    return values if all(math.isfinite(v) for v in values) else None


def x_block(
    b: bytes, p: int, end: int, step_fills: Callable[[int], list[tuple[float, ...]]]
) -> tuple[float, float, float | None, int] | None:
    """``(from, to, step, bytes consumed)`` of the block at ``p`` (``None``: not this form).

    ``step_fills(q)``: every way of reading exactly one value token over ``[q, end)`` (the span
    fill of ``opju_axis_real_form``); the ``n = 16`` form needs exactly one distinct step there.
    The block must lie in the span, ``from != to``, and a trailer byte is a small int."""
    end = min(end, len(b))
    if p + 2 > end or b[p] != _TAG or b[p + 1] not in _SIZES:
        return None
    n = b[p + 1]
    q = p + 2 + n
    if q > end:
        return None
    count = _SIZES[n]
    if n % 8 and not 0x01 <= b[q - 1] <= 0x0F:
        return None
    values = _doubles(b[p + 2 : p + 2 + 8 * count])
    if values is None or values[0] == values[1]:
        return None
    if count == 3:
        return (values[0], values[1], values[2], q - p) if q == end else None
    steps = {f[0] for f in step_fills(q)}
    if len(steps) != 1:
        return None
    return values[0], values[1], steps.pop(), end - p
