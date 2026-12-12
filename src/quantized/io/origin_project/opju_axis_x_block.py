"""A span written as one length-headed block of doubles (F-990, F-993).

A fit page's layer record (``FitLine<N>`` of an ``_SEPD`` attachment, F-583) opens its X span, and
sometimes its Y span, with ``8T <n>`` and then ``n`` bytes that are the span's values as plain
little-endian float64::

    89 10  <from f64> <to f64>              83 02 14 40   step 5.0 as a tagged compact (n = 16)
    89 18  <from f64> <to f64> <step f64>                 the step inside the block (n = 24)
    8a 0f  <from f64 minus its zero low byte> <to f64>    the first value's 7 bytes (n = 15)
    89 11  <from f64> <to f64> 9a  c2 99 02 c9 3f         the block's last byte is the lead of the
                                                          run-length step that follows (n = 17)
    89 19 / 89 11 / 80 18   the same, one small trailing int (``01`` to ``0f``)

The tag is ``89``, ``8a`` or ``80`` (X: ``89`` and ``8a``; Y: ``80``). The older readers
(``opju_axis_real_form``) know such a lead only as a two-byte flag and then demand the values as
tagged or run-length tokens, and a raw double never passes them where its low byte falls in the tag
range (``0x85`` for 21.52), so these records read as no record at all. The block is delimited by
its own length, so nothing is split or guessed: the ``n`` bytes are doubles (the first may lose its
zero low byte), then at most one tail byte, or the record is refused. A value must be one a range
can hold (zero, or 1e-9 to 1e9 in magnitude: 24 bytes of ``ee fc 9b ...`` as three doubles is
-1e235, not a reading), which also settles a length that spells two ways (a first value of 7 bytes
and a tail, or 8 bytes and no tail); a length with two readings left is refused.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import math
import struct
from collections.abc import Callable

from quantized.io.origin_project.opju_axis_tokens import _decode_compact, _plausible

__all__ = ["x_block", "y_block"]

_TAGS = (0x89, 0x8A, 0x80)
_RLE_MARKERS = (0xC1, 0xC2, 0xC3)
_MIN_N, _MAX_N = 15, 25  # the lengths seen: 15 16 17 24 25


def _raw(chunk: bytes) -> float | None:
    v = struct.unpack("<d", chunk)[0]
    return v if math.isfinite(v) and _plausible(v) else None


def _layouts(b: bytes, p: int, end: int) -> list[tuple[list[float], int | None, int]]:
    """Every reading of the block at ``p`` as ``(values, tail byte or None, block end)``: 2 or 3
    values, the first of 7 or 8 bytes and the others of 8, then no tail or one."""
    if p + 2 > end or b[p] not in _TAGS or not _MIN_N <= b[p + 1] <= _MAX_N:
        return []
    n = b[p + 1]
    q = p + 2 + n
    if q > end:
        return []
    out = []
    for count in (2, 3):
        for tail in (0, 1):
            for first in (7, 8):
                if first + 8 * (count - 1) + tail != n:
                    continue
                at = p + 2
                head = _raw(b[at : at + 8]) if first == 8 else _decode_compact(b[at : at + 7])
                if first == 7 and head is not None and head == 0.0:
                    head = None  # a compact zero is spelled without bytes
                starts = [at + first + 8 * i for i in range(count - 1)]
                rest = [_raw(b[k : k + 8]) for k in starts]
                if head is None or None in rest:
                    continue
                t = b[q - 1] if tail else None
                out.append(([head, *[v for v in rest if v is not None]], t, q))
    return out


def _span(
    b: bytes,
    p: int,
    end: int,
    step_fills: Callable[[int], list[tuple[float, ...]]],
) -> tuple[float, float, float | None, int] | None:
    found: set[tuple[float, float, float | None, int]] = set()
    for values, tail, q in _layouts(b, p, end):
        if values[0] == values[1]:
            continue
        lead_step = tail is not None and q < end and b[q] in _RLE_MARKERS
        if tail is not None and not (0x01 <= tail <= 0x0F or lead_step):
            continue
        if len(values) == 3:
            if q == end and not lead_step:
                found.add((values[0], values[1], values[2], q - p))
            continue
        steps = {f[0] for f in step_fills(q - 1 if lead_step else q)}
        if len(steps) == 1:
            found.add((values[0], values[1], steps.pop(), end - p))
    return found.pop() if len(found) == 1 else None


def x_block(
    b: bytes, p: int, end: int, step_fills: Callable[[int], list[tuple[float, ...]]]
) -> tuple[float, float, float | None, int] | None:
    """``(from, to, step, bytes consumed)`` of the X block at ``p`` (``None``: not this form).

    ``step_fills(q)``: every way of reading exactly one value token over ``[q, end)`` (the span
    fill of ``opju_axis_real_form``); a block of two doubles needs exactly one distinct step there.
    The block must lie in the span, ``from != to``, and a tail byte is a small int or the lead of
    the run-length step."""
    return _span(b, p, min(end, len(b)), step_fills)


def y_block(
    b: bytes, p: int, end: int, step_fills: Callable[[int], list[tuple[float, ...]]]
) -> tuple[float, float, float | None, int] | None:
    """The same for a Y span (the caller has authenticated its start with the X-scale flag)."""
    return _span(b, p, min(end, len(b)), step_fills)
