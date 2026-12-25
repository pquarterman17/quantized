"""The drawn Line / Arrow / Rect / Circle objects of a .opju layer, unpacked (F-410 to F-415).

Pure library: bytes in, numbers out. ``opju_drawn_shapes`` decides what is drawn.

**Unpack first.** Every drawn object is two run-length packed blocks (``opju_blocks.rle_expand``: a
token 01-7f is that many literal bytes, 80|n is n + 3 zero bytes, c0|n <b> is n + 3 copies of b),
each introduced by ``80 <clen varint>``. Read as packed bytes the same field shows as three
different forms and the attach mode as no byte at all; unpacked, every object of the corpus reads
at fixed offsets.

**The header** (the .opj 133-byte object header plus a tail that depends on the file version: 133,
137, 138, 155, 159 or 161 bytes; it starts 00 00):

========  ==================================================================================
offset    field
========  ==================================================================================
2         object type: 22 / 32 line or arrow, 21 / 31 rect or circle (23 is a bracket)
3 5 7 9   Origin's page box left, top, right, bottom as i16 (wrapped for an object off the page)
40        low nibble = ATTACH: 0 layer fractions, 1 page fractions, 2 data units; bit 10 = HIDDEN
          (the flag F-214 read from the packed bytes, COM-checked there on 2,271 titles)
70        the name, NUL terminated
107       u32 colour, the ``curve_style_color`` ocolor (01 00 00 00 palette 1, ef 00 00 01 RGB)
111       u8, 60 / 68 / 70 / 90 on a filled box: the fill's transparency in percent
========  ==================================================================================

**The body** follows the header after a few bytes, as the next packed block: 120 bytes for a line
or arrow, 130 for a rect or circle. Line / arrow: low nibble of byte 0 = number of points (2; 4 is
a curved arrow); u8 at 18 = line style; u16 at 19 = width in 1/500 pt; x[4] f64 at 32 and y[4] f64
at 64, in DRAWING order (point 1 is x[0], y[0]); u8 at 96 = head at the START, u8 at 108 = head at
the END (0 none). Rect / circle: f64 left, top, width, height at 10, 18, 26, 34; u32 fill colour at
66 (fc ff ff ff = none); u16 at 5 = border width in 1/500 pt.

Strict on the lengths: a header that is not one of those sizes, a body that is not 120 / 130
bytes reads as nothing."""

from __future__ import annotations

import math
import re
import struct
from collections.abc import Iterator
from typing import NamedTuple

from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = [
    "BoxBody",
    "LineBody",
    "ShapeObject",
    "box_body",
    "line_body",
    "shape_objects",
]

HEADER_LENGTHS = (133, 137, 138, 155, 159, 161)
LINE_TYPES = (0x22, 0x32)
BOX_TYPES = (0x21, 0x31)
_BODY_REACH = 14  # bytes between the header block and the body block
_NAME = re.compile(rb"[A-Za-z][A-Za-z0-9_]{0,30}\Z")
_BOUND = 1.0e12


class ShapeObject(NamedTuple):
    name: str
    type: int  # header byte 2
    attach: int  # low nibble of header byte 40
    hidden: bool  # bit 10 of the same byte (F-214, F-415)
    box: tuple[int, int, int, int]  # Origin's page box: left, top, right, bottom
    colour: int  # u32 at 107
    shade: int  # header byte 111 (60, 70, 90 on boxes: read as a percentage by nobody yet)
    body: bytes  # the unpacked body block
    where: int  # offset of the header block in the stream


class LineBody(NamedTuple):
    xs: tuple[float, ...]  # drawing order, 2 points (4 for a curve)
    ys: tuple[float, ...]
    style: int
    width: float  # points
    head_start: int
    head_end: int


class BoxBody(NamedTuple):
    left: float
    top: float
    width: float
    height: float
    fill: int  # u32; 0xFFFFFFFC = none
    border: float  # points


def _varint(b: bytes, p: int) -> tuple[int, int]:
    v = s = 0
    while p < len(b) and s < 35:
        c = b[p]
        p += 1
        v |= (c & 0x7F) << s
        s += 7
        if not c & 0x80:
            return v, p
    return -1, p


def _block(b: bytes, p: int, stop: int, lo: int, hi: int) -> tuple[bytes, int] | None:
    """The unpacked block of the ``80 <clen> <tokens>`` at ``p`` when its size is in ``lo..hi``."""
    if p >= stop or b[p] != 0x80:
        return None
    n, q = _varint(b, p + 1)
    if n < 1 or q + n > stop or n > 4 * hi:
        return None
    e = rle_expand(b, q, n, hi)
    if e is None or not lo <= len(e) <= hi:
        return None
    return e, q + n


def _header(b: bytes, p: int, stop: int) -> tuple[bytes, int] | None:
    got = _block(b, p, stop, min(HEADER_LENGTHS), max(HEADER_LENGTHS))
    if got is None or len(got[0]) not in HEADER_LENGTHS:
        return None
    e = got[0]
    if e[0] != 0 or e[1] != 0 or e[2] not in (*LINE_TYPES, *BOX_TYPES):
        return None
    return got


def shape_objects(b: bytes, start: int, end: int) -> list[ShapeObject]:
    """Every drawn line, arrow, rect and circle packed in ``b[start:end)``, in stream order."""
    out: list[ShapeObject] = []
    p = start
    while True:
        p = b.find(b"\x80", p, end)
        if p < 0:
            return out
        got = _header(b, p, end)
        if got is None:
            p += 1
            continue
        e, after = got
        z = e.find(b"\x00", 70)
        raw = e[70:z] if z > 70 else b""
        body = None
        if _NAME.match(raw):
            size = 120 if e[2] in LINE_TYPES else 130
            for d in range(_BODY_REACH):
                body = _block(b, after + d, end, size, size)
                if body is not None:
                    break
        if body is not None:
            left, top, right, bottom = struct.unpack_from("<4h", e, 3)
            out.append(
                ShapeObject(
                    raw.decode("ascii"),
                    e[2],
                    e[40] & 0x0F,
                    bool(e[40] & 0x10),
                    (left, top, right, bottom),
                    struct.unpack_from("<I", e, 107)[0],
                    e[111],
                    body[0],
                    p,
                )
            )
            p = body[1]
        else:
            p += 1


def line_body(body: bytes) -> LineBody | None:
    """The two end points, style, width and heads of a 120-byte line / arrow body, or ``None``.

    ``None`` for another length and for a curve (a point count other than 2).
    """
    if len(body) != 120 or body[0] & 0x0F != 2:
        return None
    xs = struct.unpack_from("<2d", body, 32)
    ys = struct.unpack_from("<2d", body, 64)
    if not all(math.isfinite(v) and abs(v) <= _BOUND for v in (*xs, *ys)):
        return None
    return LineBody(
        xs, ys, body[18], struct.unpack_from("<H", body, 19)[0] / 500.0, body[96], body[108]
    )


def box_body(body: bytes) -> BoxBody | None:
    """``left top width height``, fill and border of a 130-byte rect / circle body, or ``None``."""
    if len(body) != 130:
        return None
    left, top, width, height = struct.unpack_from("<4d", body, 10)
    if not all(math.isfinite(v) and abs(v) <= _BOUND for v in (left, top, width, height)):
        return None
    if width <= 0 or height <= 0:
        return None
    return BoxBody(
        left,
        top,
        width,
        height,
        struct.unpack_from("<I", body, 66)[0],
        struct.unpack_from("<H", body, 5)[0] / 500.0,
    )


def object_blocks(
    b: bytes,
    start: int,
    end: int,
    types: tuple[int, ...],
    body_sizes: tuple[int, ...],
    names: re.Pattern[bytes] = _NAME,
    stop: int | None = None,
) -> Iterator[tuple[int, bytes, bytes, int]]:
    """``(offset, header, body, body_end)`` of every object of header type ``types`` whose body
    block expands to one of ``body_sizes``: the block walk ``shape_objects`` does, for any kind.

    The header block starts in ``b[start:end)`` and the body follows within ``_BODY_REACH`` bytes;
    both end before ``stop`` (default ``end``). ``names``: what the object's name must match.
    """
    p = start
    stop = end if stop is None else stop
    while True:
        p = b.find(b"\x80", p, end)
        if p < 0:
            return
        got = _block(b, p, stop, min(HEADER_LENGTHS), max(HEADER_LENGTHS))
        if got is None or len(got[0]) not in HEADER_LENGTHS:
            p += 1
            continue
        e = got[0]
        z = e.find(b"\x00", 70)
        if e[0] or e[1] or e[2] not in types or z <= 70 or not names.match(e[70:z]):
            p += 1
            continue
        for d in range(_BODY_REACH):
            body = _block(b, got[1] + d, stop, min(body_sizes), max(body_sizes))
            if body is not None and len(body[0]) in body_sizes:
                yield p, e, body[0], body[1]
                p = body[1]
                break
        else:
            p += 1
