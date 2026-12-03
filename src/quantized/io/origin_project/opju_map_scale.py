"""The colour scale of an ``.opju`` heatmap / contour plot: its levels and its colours (F-375).

A matrix plot's curve token (``opju_map_plots``) opens a sparse-grammar record
(``opju_layer_record``: ``0x01..0x7f`` n literals, ``0x80..0xbf`` zero run,
``0xc0..0xff`` + byte repeat) that, once expanded, holds the plot's colour
scale as a TABLE OF 64-BYTE ENTRIES, one per colour level:

```
+0   4 bytes   R G B 01     the colour (type 1 RGB, the ``01 BB GG RR`` dword of
                            ``curve_style_color``, little endian)
+8   f64        the level   a z value, ascending down the table
```

A scale that spans ``[lo, hi]`` in 256 steps has an entry at ``lo + k * (hi - lo)
/ 256`` for ``k = 0 .. 256``: 257 colours, the first level written two or three
times (a leading entry in a neutral grey at the same level is the table's head
and is not a level colour; it is dropped here with the other duplicates, the
last entry of a level standing for it).

Evidence (2026-12-02, public corpus ``jiahehu2000`` gallery, 4 projects, 8 map
layers; no COM):

* PREV: the saved page previews draw white at 0 and dark navy at the top of the
  scale; the table runs ``#F7FBFF`` .. ``#08306B`` (ColorBrewer Blues) over
  ``[0, 1]`` (``01_ten_actions_light``, ``02_ten_actions_dark``,
  ``04_confusion_matrix``) and ``[0, 3]`` (``06_reservoir_state_map``).
* DIST: the table's first and last level equal the y axis of the page's
  colour-bar layer (layer 2: ``0..1`` step 0.2, ``0..3`` step 0.6) in every one
  of the four pages: two fields written by different records agree.
* NEG: a map whose plot record holds no such table (the generator's default
  scale, ``heatmap_matrix`` specimen) gets none: ``None``, and the figure keeps
  ``map_scale_not_decoded``.

Only a table that is complete, ascending and EVENLY spaced is read (a level
list the app could not draw as a continuous scale is refused, not rounded).

Pure library: bytes in, a plain dict out.
"""

from __future__ import annotations

import struct
from typing import Any

__all__ = ["decode_map_scale", "expand_tokens"]

_ENTRY = 64
_MIN_ENTRIES = 16
_EXPAND = 24_000  # 257 entries of 64 bytes and the record before them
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


def _entries(e: bytes, o: int) -> list[tuple[float, bytes]]:
    """The run of consecutive 64-byte entries starting at ``o``: (level, rgb)."""
    run: list[tuple[float, bytes]] = []
    last = -1.0
    while o + _ENTRY <= len(e) and e[o + 3] == 1:
        level = struct.unpack_from("<d", e, o + 8)[0]
        if level != level or level < last or abs(level) > 1e300:
            break
        run.append((level, e[o : o + 3]))
        last = level
        o += _ENTRY
    return run


def _hex(rgb: bytes) -> str:
    return "#" + rgb.hex().upper()


def decode_map_scale(b: bytes, token_pos: int) -> dict[str, Any] | None:
    """``{"range": [lo, hi], "colors": ["#RRGGBB", ...]}`` of the plot whose curve
    token starts at ``token_pos`` (the colours at ``lo + k * (hi - lo) / (n - 1)``),
    or ``None`` when its record holds no complete, even, ascending colour table."""
    e = expand_tokens(b, token_pos + _START, _EXPAND)
    best: list[tuple[float, bytes]] = []
    # an entry begins with its colour; scan every offset for a run (the table is
    # the longest one, and a run starting inside it is a suffix of it)
    for o in range(1, len(e) - _ENTRY):
        if e[o + 3] != 1 or o + _MIN_ENTRIES * _ENTRY > len(e):
            continue
        run = _entries(e, o)
        if len(run) > len(best):
            best = run
        if len(best) >= _MIN_ENTRIES and len(run) < len(best):
            break
    if len(best) < _MIN_ENTRIES:
        return None
    levels: list[float] = []
    colors: list[bytes] = []
    for level, rgb in best:
        if levels and level == levels[-1]:
            colors[-1] = rgb  # the last entry of a level stands for it
        else:
            levels.append(level)
            colors.append(rgb)
    if len(levels) < _MIN_ENTRIES:
        return None
    lo, hi = levels[0], levels[-1]
    step = (hi - lo) / (len(levels) - 1)
    if not step > 0.0 or any(
        abs(levels[i] - (lo + i * step)) > 1e-6 * step for i in range(len(levels))
    ):
        return None
    return {"range": [lo, hi], "colors": [_hex(c) for c in colors]}
