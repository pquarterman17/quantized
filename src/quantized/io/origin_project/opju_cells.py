"""The Text & Numeric cell stream of an ``.opju`` column record (``opju_records``).

``<cell>*`` then the terminator ``ce fa``. A cell opens with a u16: ``00 00`` one numeric
value-spec; ``01 00`` one text reference (varint); ``ff ff <n:varint> <kind>`` a run of n cells,
kind ``00`` a float64 segment list, kind ``01`` a text-reference segment list (ZigZag varint: -m =
m varint references, +k = k copies of one). Pure library: bytes in, arrays out.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.io.origin_project.opju_codec import CodecError, _read_varint, _zigzag
from quantized.io.origin_project.opju_values import read_segments, read_value

__all__ = ["Reject", "cells", "text_refs", "varint"]

_TERMINATOR = b"\xce\xfa"


class Reject(Exception):
    """A record that does not parse under its header's grammar."""


def varint(b: bytes, p: int) -> tuple[int, int]:
    try:
        return _read_varint(b, p)
    except CodecError as exc:
        raise Reject("varint ran off the buffer") from exc


def text_refs(b: bytes, p: int, n: int) -> tuple[list[int], int]:
    """A text-reference segment list covering exactly ``n`` cells."""
    refs: list[int] = []
    while len(refs) < n:
        raw, p = varint(b, p)
        count = _zigzag(raw)
        if count == 0 or len(refs) + abs(count) > n:
            raise Reject("text-reference run overruns its cell count")
        if count > 0:
            ref, p = varint(b, p)
            refs.extend([ref] * count)
        else:
            for _ in range(-count):
                ref, p = varint(b, p)
                refs.append(ref)
    return refs, p


def cells(
    b: bytes, p: int, rows: int
) -> tuple[NDArray[np.float64], NDArray[np.int64], NDArray[np.bool_], int]:
    """Decode a Text&Numeric cell stream; return ``(values, refs, is_text, end)``.

    ``values`` is NaN wherever the cell is text or empty; ``refs`` holds the
    string-heap reference of each text cell (0 elsewhere).
    """
    values = np.full(rows, np.nan)
    refs = np.zeros(rows, dtype=np.int64)
    is_text = np.zeros(rows, dtype=bool)
    i = 0
    while i < rows:
        if p + 2 > len(b):
            raise Reject("cell stream ran off the buffer")
        kind = b[p] | (b[p + 1] << 8)
        p += 2
        if kind == 0x0000:
            got = read_value(b, p)
            if got is None:
                raise Reject(f"unknown value tag 0x{b[p]:02x}" if p < len(b) else "truncated")
            values[i], p = got
            i += 1
        elif kind == 0x0001:
            refs[i], p = varint(b, p)
            is_text[i] = True
            i += 1
        elif kind == 0xFFFF:
            n, p = varint(b, p)
            if n == 0 or i + n > rows or p >= len(b):
                raise Reject("cell run overruns the row count")
            run_kind = b[p]
            p += 1
            if run_kind == 0x00:
                seg = read_segments(b, p, n)
                if seg is None:
                    raise Reject("numeric run does not parse")
                values[i : i + n], p = seg
            elif run_kind == 0x01:
                refs[i : i + n], p = text_refs(b, p, n)
                is_text[i : i + n] = True
            else:
                raise Reject(f"unknown cell-run kind 0x{run_kind:02x}")
            i += n
        else:
            raise Reject(f"unknown cell kind 0x{kind:04x}")
    if b[p : p + 2] != _TERMINATOR:
        raise Reject("cell stream is not closed by ce fa")
    return values, refs, is_text, p + 2
