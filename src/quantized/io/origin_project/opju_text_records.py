"""The Text, Legend and title objects of a .opju layer, from their unpacked records (F-440 to
F-449).

Pure library: bytes in, records out. ``opju_text_marks`` decides what is drawn.

**Unpack first.** A text object is two run-length packed blocks (``opju_blocks.rle_expand``), each
introduced by ``80 <clen varint>``, then its text: a HEADER that expands to 133, 137, 138, 159 or
161 bytes (the drawn-object header of ``opju_shape_records``, object type 0), one ``00`` byte, a
BODY
of 103 bytes (the 133 / 137 / 138 headers) or 111 (159 / 161), and the text as ``<tlen> <text> 00``
(``tlen`` one byte below 0x80, two above: ``lo & 7f | hi << 7``; NUL counted). Read as packed bytes
the same field showed as six lengths, three rotation shapes, three anchor codes and a size record
in two widths (F-335 to F-338): every packing nobody listed was a note that was missing.

========  ====================================================================================
header    field
========  ====================================================================================
3 5 7 9   Origin's page box left, top, right, bottom as i16 (wrapped for an object off the page)
19 27     the position, two f64 (see ``attach``)
40        low nibble = ATTACH (0 layer fractions, 1 page fractions, 2 data units); bit 10 = HIDDEN
70        the name, NUL terminated
107       u32 text colour, the ``curve_style_color`` ocolor
========  ====================================================================================

========  ====================================================================================
body      field
========  ====================================================================================
2         u16 rotation in tenths of a degree
4         u16 font size
8         horizontal alignment (Origin ``halign``)
102       the anchor code: 00 = Origin's anchor 1 (top-left), 06 = 4, 0e = 6, 08 = 3, 80 = 0 ...
========  ====================================================================================

Strict on every length: a header that is not one of the five sizes, a body that is not 103 / 111
bytes, a name that is not an identifier, or a text that is not a valid string reads as nothing.
"""

from __future__ import annotations

import math
import struct
import unicodedata
from typing import NamedTuple

from quantized.io.origin_project.opju_shape_records import object_blocks

__all__ = ["TextRecord", "record_at", "text_records"]

TEXT_TYPE = 0
BODY_SIZES = (103, 111)
_BOUND = 1.0e6
_CTRL_OK = "\r\n\t"


class TextRecord(NamedTuple):
    name: str
    attach: int  # low nibble of header byte 40
    hidden: bool  # bit 10 of the same byte
    box: tuple[int, int, int, int]  # page box left, top, right, bottom (i16, may wrap)
    a: float  # f64 at header 19
    b: float  # f64 at header 27
    colour: int  # u32 at header 107
    rotation: int  # tenths of a degree
    font: int  # u16 at body 4
    halign: int  # body byte 8
    anchor: int  # Origin's anchor, 0..6 or the raw code when unknown (-1)
    text: str | None  # None when no strict string follows the body
    start: int  # offset of the packed header block
    end: int  # offset just past the text (or the body)
    body: bytes = b""  # the unpacked body block (census and tests)

    @property
    def size(self) -> tuple[int, int] | None:
        """The box's ``(width, height)`` in page units from the header box, or ``None``."""
        left, top, right, bottom = self.box
        w, h = (right - left) % 65536, (bottom - top) % 65536
        return (w, h) if 0 < w < 30000 and 0 < h < 30000 else None


# body byte 102 -> Origin's ``anchor``; every pair is one-to-one on Origin's read-back (F-441)
_ANCHORS = {0x00: 1, 0x80: 0, 0x06: 4, 0x0E: 6, 0x08: 3, 0x02: 7, 0x0A: 9, 0x26: 5}
_HALIGN = {0x00: 0, 0x06: 1, 0x26: 1}  # body byte 8 -> Origin's ``halign`` (0 left, 1 centre)


def _text(b: bytes, p: int, stop: int) -> tuple[str, int] | None:
    """The ``<tlen> <text> 00`` string at ``p`` and the offset after it, or ``None``."""
    if p >= stop:
        return None
    n = b[p]
    q = p + 1
    if n >= 0x80:
        if p + 1 >= stop:
            return None
        n = (n & 0x7F) | b[p + 1] << 7
        q = p + 2
    if n < 1 or q + n > stop or b[q + n - 1] != 0:
        return None
    try:
        text = b[q : q + n - 1].decode("utf-8")
    except UnicodeDecodeError:
        return None
    if any(unicodedata.category(c).startswith("C") and c not in _CTRL_OK for c in text):
        return None
    return text, q + n


def text_records(b: bytes, start: int, end: int) -> list[TextRecord]:
    """Every text-type object whose header block starts in ``b[start:end)``, in stream order."""
    out: list[TextRecord] = []
    for pos, head, body, after in object_blocks(b, start, end, (TEXT_TYPE,), BODY_SIZES):
        a, c = struct.unpack_from("<2d", head, 19)
        if not (math.isfinite(a) and math.isfinite(c)) or abs(a) > _BOUND or abs(c) > _BOUND:
            a = c = math.nan
        z = head.find(b"\x00", 70)
        got = _text(b, after, end)
        out.append(
            TextRecord(
                head[70:z].decode("ascii"),
                head[40] & 0x0F,
                bool(head[40] & 0x10),
                struct.unpack_from("<4h", head, 3),
                a,
                c,
                struct.unpack_from("<I", head, 107)[0],
                struct.unpack_from("<H", body, 2)[0],
                struct.unpack_from("<H", body, 4)[0],
                _HALIGN.get(body[8], -1),
                _ANCHORS.get(body[102], -1),
                got[0] if got else None,
                pos,
                got[1] if got else after,
                body,
            )
        )
    return out


def record_at(records: list[TextRecord], pos: int, name: str) -> TextRecord | None:
    """The record whose packed header block holds the name header at ``pos`` and bears ``name``."""
    for r in records:
        if r.start <= pos < r.end and r.name == name:
            return r
    return None
