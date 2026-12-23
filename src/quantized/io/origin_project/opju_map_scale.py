"""The colour scale of an ``.opju`` heatmap plot: its levels and its colours (F-375, F-1600).

A matrix plot's curve token (``opju_map_plots``) opens a sparse-grammar record
(``opju_layer_record``: ``0x01..0x7f`` n literals, ``0x80..0xbf`` zero run,
``0xc0..0xff`` + byte repeat). Once expanded it holds the plot's colour scale at
a place its own header names::

    +0    u32 0x60
    +4    u32 N + 25
    +8    u32 N          the number of colours (LabTalk layer.cmap.numColors)
    +28   00000000 fc080000 04000000
    +290  N + 3 entries of 64 bytes:
          head      not read
          below     the colour under the first level (cmap.colorbelow)
          N levels  colour k and level z_k (cmap.color_k, cmap.z_k)
          top       the colour above (cmap.colorabove) and the top level (cmap.zmax)

    entry: +0 colour dword, +8 f64 level. Colour: ``0x01BBGGRR`` RGB, ``0x000000ii`` a
    0-based index into Origin's 24 colours, ``0xFFFFFFFC`` none.

Band k is ``[z_k, z_k+1)``; the last band also holds ``zmax``. Levels are read as
stored, so log and hand-typed (uneven) levels are exact.

Evidence: 39 map layers of 8 corpus projects, count, every level and every colour
equal to Origin 2026b ``layer.cmap`` read back; specimens differing in one setting
(level count, one level, one colour, index colours, above colour, log levels).

Fail closed: a record without the header, levels that do not ascend, a colour
that is none or unknown inside the scale, or more than ``MAX_COLOURS`` colours
give ``None`` (the figure says ``map_scale_not_decoded``). Whether the data cells
outside the levels can be drawn is checked against the matrix in
``opju_map_scale_fit``.

Pure library: bytes in, a plain dict out.
"""

from __future__ import annotations

import math
import struct
from typing import Any

from quantized.io.origin_project.curve_style_color import ocolor_to_rgb

__all__ = ["MAX_COLOURS", "decode_map_scale", "expand_tokens"]

MAX_COLOURS = 1000
_ENTRY = 64
_HEAD = 290  # header start -> first entry
_MARK = bytes.fromhex("00000000fc08000004000000")
_MARK_AT = 28
_EXPAND = 130_000
_SEARCH = 4096  # the plot's own header; a later one belongs to another record
_NONE = 0xFFFFFFFC
_START = 3  # the curve token is ``<id chunk>``: its sparse stream starts 3 bytes in


def expand_tokens(b: bytes, p: int, length: int) -> bytes:
    """Up to ``length`` bytes of the sparse stream at ``p`` (independent tokens,
    as ``opju_layer_record.expand_sparse``); a ``00`` token is a record
    boundary and is skipped; the stream is cut short where it ends or turns malformed."""
    out = bytearray(1)  # the record's offset-0 byte
    n = len(b)
    while len(out) < length:
        if p >= n:
            break
        t = b[p]
        if t == 0:  # a record boundary: the next record's tokens follow
            p += 1
            continue
        if t < 0x80:
            if p + 1 + t > n:
                break
            out += b[p + 1 : p + 1 + t]
            p += 1 + t
        elif t < 0xC0:
            out += bytes(t - 0x80 + 3)
            p += 1
        else:
            if p + 2 > n:
                break
            out += bytes([b[p + 1]]) * (t - 0xC0 + 3)
            p += 2
    return bytes(out)


def _header(e: bytes) -> tuple[int, int] | None:
    """``(first entry offset, N)`` of the record's colour scale, or ``None``."""
    p = e.find(b"\x60\x00\x00\x00")
    while 0 <= p < _SEARCH and p + _MARK_AT + len(_MARK) <= len(e):
        more, n = struct.unpack_from("<II", e, p + 4)
        if more == n + 25 and e[p + _MARK_AT : p + _MARK_AT + len(_MARK)] == _MARK:
            return (p + _HEAD, n) if 1 <= n <= MAX_COLOURS else None
        p = e.find(b"\x60\x00\x00\x00", p + 1)
    return None


def _colour(raw: int) -> str | None:
    """``#RRGGBB`` of a stored colour dword; ``None`` for none / auto / unknown."""
    if raw >> 24 == 1:
        return ocolor_to_rgb(raw)
    return ocolor_to_rgb(raw + 1) if raw >> 24 == 0 else None  # a 0-based index on disk


def decode_map_scale(b: bytes, token_pos: int) -> dict[str, Any] | None:
    """``{"range": [z1, zmax], "colors": [N], "levels": [N + 1], "above", "below"}``
    of the plot whose curve token starts at ``token_pos`` (module docstring), or
    ``None``. ``above`` / ``below`` are ``None`` for Origin's "none"."""
    e = expand_tokens(b, token_pos + _START, _EXPAND)
    found = _header(e)
    if found is None:
        return None
    start, n = found
    if start + _ENTRY * (n + 3) > len(e):
        return None
    entries = [
        struct.unpack_from("<I4xd", e, start + _ENTRY * k) for k in range(n + 3)
    ]
    _head, below, *levels = entries  # the head's level varies by Origin version: not read
    z = [level for _, level in levels]
    if not all(math.isfinite(v) for v in z) or any(a >= b for a, b in zip(z, z[1:], strict=False)):
        return None
    colors = [_colour(raw) for raw, _ in levels[:-1]]
    ends = [levels[-1][0], below[0]]
    if any(c is None for c in colors) or any(r != _NONE and _colour(r) is None for r in ends):
        return None
    above, under = (None if r == _NONE else _colour(r) for r in ends)
    return {
        "range": [z[0], z[-1]],
        "colors": colors,
        "levels": z,
        "above": above,
        "below": under,
    }
