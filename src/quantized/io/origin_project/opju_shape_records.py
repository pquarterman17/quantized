"""Where a ``.opju`` drawn ``Line*`` / ``Rect*`` / ``Circle*`` object sits (F-410 to F-414).

Pure library: bytes in, numbers out. ``opju_drawn_shapes`` decides what is drawn.

**The field run (F-410).** After the object's name field every ``Line`` / ``Arrow`` record carries a
run of ``<tag> <len> <payload>`` fields that ends at the marker ``<tag> 06|09 <w> 00 00 <h>``
(a size, 2500 x 5000 or 2050 x 4100, that the record repeats a few bytes later) and starts after a
``<tag> 01 01`` field. The run holds the two end points as ``x1 x2`` then ``y1 y2``. Each
coordinate pair is a 16-byte little-endian blob ``[x1:f64][x2:f64]`` whose LEADING zero bytes
(the low mantissa bytes of ``x1``) were dropped, so a field of ``n`` bytes is the blob's last
``n``. Three shapes are read, all verified against Origin's own boxes
(``tools/plot_corpus/page_size_oracle``) and nothing else:

- ``<tag> 10 <x1 x2>  8d 10 <y1 y2>``: both pairs in full. The tag of the x field names the
  coordinate system: ``82`` data units (Origin's ``attach`` 2), ``86`` fractions of the PAGE (1),
  ``88`` / ``89`` fractions of the layer frame, y from the top (0);
- ``<c1> <c2>  8d 10 <y1 y2>``: ``x1`` and ``x2`` in two short fields, each the last ``n`` (2 to 8)
  bytes of one f64; data units;
- ``<tag> <n> <x1 x2>  8d 10 <y1 y2>`` with one x field of 3 to 15 bytes (right-aligned in the
  16-byte blob, so ``x1`` has a short mantissa, usually 0); data units.

Any other run (a y pair that is a single value, a coordinate in a one-byte field, a run that
does not end at the marker) reads as ``None``: the object is refused, never guessed.

**Which end is which (F-411).** The record gives ``(x1, y1)`` and ``(x2, y2)``; Origin's box is the
bounding box of the two points and cannot say which diagonal a SLOPED line runs along, and the
corpus holds no Origin picture of a sloped line or arrow. So the reader returns the points in
record order and the caller draws only the line whose answer does not depend on the order: one
that is horizontal or vertical. A sloped line, and every arrow (whose head end is not decoded),
is refused.

**Rectangles and ellipses (F-412).** The record holds four f64 ``left top width height`` directly
before the ``00 00 80 3f 87 02 80 3f`` run (a float 1.0 and a field), in the fractions of the layer
frame (attach 0; y from the top) or of the page (attach 1). A box has no order to get wrong.

Pure library: bytes in, tuples out.
"""

from __future__ import annotations

import math
import re
import struct
from typing import NamedTuple

__all__ = ["BoxRecord", "LineRecord", "box_record", "line_record"]

# the marker: a size <w:u16> 00 00 <h:u16> the record repeats soon after
_MARK = re.compile(rb"[\x80-\xff][\x06\x09](..)\x00\x00(..)(?=.{0,8}?\1\x00\x00\2)", re.DOTALL)
_START = re.compile(rb"[\x80-\xff]\x01\x01")
_ATTACH_BY_TAG = {0x82: 2, 0x86: 1, 0x88: 0, 0x89: 0}
_Y_TAG = 0x8D
_WINDOW = 260
_BOUND = 1.0e12
_BOX_TAIL = bytes([0x00, 0x00, 0x80, 0x3F, 0x87, 0x02, 0x80, 0x3F])
_BOX_WINDOW = 240


class LineRecord(NamedTuple):
    attach: int  # 0 layer fractions, 1 page fractions, 2 data units
    x1: float
    x2: float
    y1: float
    y2: float
    form: str  # "pair", "short" or "blob": which shape of the field run was read


class BoxRecord(NamedTuple):
    attach: int  # 0 layer fractions (y from the top), 1 page fractions
    left: float
    top: float
    width: float
    height: float


def _name_end(b: bytes, pos: int, name_len: int) -> int:
    return pos + 2 + b[pos + 1] + 2 + name_len


def _fields(seg: bytes, start: int, stop: int) -> list[tuple[int, bytes]] | None:
    """The ``(tag, payload)`` fields tiling ``seg[start:stop]`` exactly, else ``None``."""
    out: list[tuple[int, bytes]] = []
    p = start
    while p < stop:
        if p + 2 > stop or seg[p] < 0x80:
            return None
        n = seg[p + 1]
        if n > 16 or p + 2 + n > stop:
            return None
        out.append((seg[p], seg[p + 2 : p + 2 + n]))
        p += 2 + n
    return out if p == stop else None


def _double(payload: bytes) -> float | None:
    """The f64 whose last ``len(payload)`` little-endian bytes are ``payload`` (rest zero)."""
    if not 2 <= len(payload) <= 8:
        return None
    v = struct.unpack("<d", bytes(8 - len(payload)) + payload)[0]
    return v if math.isfinite(v) and abs(v) <= _BOUND else None


def _blob(payload: bytes) -> tuple[float, float] | None:
    """``(a, b)`` of a 16-byte ``[a:f64][b:f64]`` blob whose leading zero bytes were dropped."""
    if not 3 <= len(payload) <= 16:
        return None
    a, b = struct.unpack("<2d", bytes(16 - len(payload)) + payload)
    if not (math.isfinite(a) and math.isfinite(b)) or max(abs(a), abs(b)) > _BOUND:
        return None
    return a, b


def line_record(b: bytes, pos: int, name_len: int) -> LineRecord | None:
    """The end points of the ``Line`` / ``Arrow`` whose name header is at ``pos`` (docstring)."""
    ne = _name_end(b, pos, name_len)
    seg = b[ne : ne + _WINDOW]
    mark = _MARK.search(seg)
    if mark is None:
        return None
    runs: list[list[tuple[int, bytes]]] = []
    for start in _START.finditer(seg, 0, mark.start()):
        fields = _fields(seg, start.end(), mark.start())
        if fields is not None:
            runs.append(fields)
    if not runs:
        return None
    fields = runs[0]
    if not fields or fields[-1][0] != _Y_TAG or len(fields[-1][1]) != 16:
        return None
    y = _blob(fields[-1][1])
    head = fields[:-1]
    if y is None or not head:
        return None
    if len(head) == 1:
        tag, payload = head[0]
        x = _blob(payload)
        if x is None:
            return None
        if len(payload) == 16:
            attach = _ATTACH_BY_TAG.get(tag)
            return None if attach is None else LineRecord(attach, x[0], x[1], y[0], y[1], "pair")
        return LineRecord(2, x[0], x[1], y[0], y[1], "blob")
    if len(head) == 2:
        x1, x2 = _double(head[0][1]), _double(head[1][1])
        if x1 is None or x2 is None:
            return None
        return LineRecord(2, x1, x2, y[0], y[1], "short")
    return None


def box_record(b: bytes, pos: int, name_len: int) -> BoxRecord | None:
    """``left top width height`` of the ``Rect`` / ``Circle`` at ``pos`` (module docstring)."""
    ne = _name_end(b, pos, name_len)
    seg = b[ne : ne + _BOX_WINDOW]
    j = seg.find(_BOX_TAIL)
    if j < 32:
        return None
    left, top, width, height = struct.unpack("<4d", seg[j - 32 : j])
    vals = (left, top, width, height)
    if not all(math.isfinite(v) and abs(v) <= 50.0 for v in vals) or width <= 0 or height <= 0:
        return None
    return BoxRecord(-1, left, top, width, height)
