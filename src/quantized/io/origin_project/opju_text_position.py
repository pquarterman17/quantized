"""Where a ``.opju`` Text or Legend object sits (F-335 to F-338), read from its own record.

``annotation_marks.opju_text_fractions`` reads the position at a fixed distance before the name
header, for the direct text frame only. A 2026b object keeps the same two float64 in a
length-prefixed field ``<85|86> <n> <a:8> <b:8> <tail>`` whose distance to the header differs.

**The field (F-335).** The LAST field of that shape that ends before the header and starts within
``_LOOKBACK`` bytes of it, with ``n`` in 13 / 17 / 1f / 21 and both doubles finite and plausible.
Over the 2,577 Text and Legend objects with a unique header: ``85 1f`` 1,038, ``85 13`` 859,
``86 1f`` 105, ``85 17`` 62, ``86 13`` 55, ``85 21`` 21.

**The units (F-336).** The attach mode is the flag byte of the rectangle record inside the tail,
``<80|88> 00 <k> 00 00 <flag> ...``: ``flag & 3`` = 0 / 1 / 2. Against Origin's own ``attach`` of
2,689 placed objects, 1,860 attach-0 and 829 attach-2 agree, none reads another mode. A field with
no such tail (``n`` = 13) is attach 0 on all 934 oracle objects. Mode 0 is the box's corner as
fractions of the layer's axis range (x from the left, y from the TOP; a log axis takes the
fraction of the decade span, as ``annotation_marks.frac_to_data``); mode 2 is the same corner in
DATA units; mode 1 is a fraction of the PAGE (the box's top-left as ``left / width`` and
``top / height`` of the page: F-358); it needs the page size to reach a layer (``opju_text_marks``).

**The box and the oracle (F-337).** Origin's ``x`` / ``y`` of an object is its box CENTRE. The size
record ``84 04 <w:u16> <h:u16>`` (or ``84 03 <w:u16> <h:u8>``), in unrotated page units, follows the
name field and ends ``<80|81> 02 <80|81> fc c0 ff``. Over the left-anchored notes of attach 0,
``x = field + w / 2`` to within 0.002 of the axis range on 92 % (0.02 on 97 %, 0.05 on 99 %) of the
459 notes; ``y`` sits 0.006 of the axis range above ``field + h / 2`` (a descent, not a corner).

**The anchor (F-337).** The byte in front of the style run (``90 00`` / ``94 0x`` / ``aa 00``, after
``85 01``, ``84 01`` or ``00``) says which point of the box the field names. Census of
``(x - field) / w`` on attach 0: a note reads 0.50 for 0x28 (107), 0x68 (529) and 0xe8 (31) and a
legend 0.52 for 0x48 (253), 0x68 (43) and 0x08 (20): the LEFT edge. A legend with 0xc8 (39) reads
-0.48 (the RIGHT edge), a note with 0x08 (42) reads 0.00 (the centre). Only the left sets are
drawn; ``left_anchored`` is that test.

**Rotation (F-338).** The record before the size holds the rotation in tenths of a degree in one of
three shapes: ``80 <k> 81 01 <font>`` (no field: 0), ``80 <k> 05 00 00 <rot:2> <font>`` or
``80 <k> 0b <x> <y> <rot:2> ...``. Over every axis title: ``XB`` / ``XT`` read 0 on 6,636 of
6,678 and ``YL`` / ``YR`` read 900 on 6,541 of 6,635. The size is the unrotated text, so it cannot
place a rotated object, and an unrecognised shape is not a proof of 0.

Pure library: bytes in, tuples out.
"""

from __future__ import annotations

import math
import re
import struct
from typing import NamedTuple

__all__ = ["Placement", "left_anchored", "text_placement"]

_LOOKBACK = 72  # bytes before the header searched for the field (measured 32-36 for the tag)
_LENS = (0x13, 0x17, 0x1F, 0x21)  # field lengths the census covers
_BOUND = 1.0e6  # attach 2 holds data units: any finite value of a plausible magnitude
_SIZE = re.compile(rb"\x84([\x03\x04])(.{3,4}?)[\x80\x81]\x02[\x80\x81]\xfc\xc0\xff", re.DOTALL)
_BODY = re.compile(
    rb"\x80.(?:\x81\x01.|\x05\x00\x00(..)|\x0b..(..))", re.DOTALL
)  # the three shapes of the rotation record (module docstring)
_SIZE_WINDOW = 110
# the anchor byte (module docstring): the byte in front of the style run
_ANCHOR = re.compile(
    rb"(?:\x85[\x01\x02]|\x84\x01|\x00)(.)(?:\x90\x00|\x94[\x00\x01]|\xaa\x00|\x95\x00|\xa6\x01)",
    re.DOTALL,
)
_LEFT_TEXT = frozenset({0x28, 0x68, 0xE8})
_LEFT_LEGEND = frozenset({0x48, 0x68, 0x08})
_ANCHOR_WINDOW = 40
# the text-box style run, and the field after it that names Origin's ``anchor`` (F-360)
_STYLE_RUN = bytes([0x98, 0x07, 0x7C, 0, 0x7C, 0, 0x7C, 0, 0x7C])
_STYLE_WINDOW = 160


class Placement(NamedTuple):
    attach: int  # 0 layer fractions, 1 page fractions (F-358), 2 data units
    a: float
    b: float
    rotation: int | None  # tenths of a degree, None when the record shape is not recognised
    size: tuple[int, int] | None  # page units, unrotated box
    anchor: int | None  # the anchor byte (module comment), None when absent
    corner: bool | None = None  # True: the field is the box's top-left corner (F-360)
    origin_anchor: int | None = None  # Origin's ``anchor``: 1, 4, 6 (F-360); None when not read


def _field(b: bytes, pos: int) -> tuple[float, float, int, bytes] | None:
    """``(a, b, n, tail)`` of the position field nearest before the header at ``pos``."""
    for i in range(pos - 20, max(-1, pos - _LOOKBACK - 1), -1):
        if b[i] not in (0x85, 0x86) or b[i + 1] not in _LENS:
            continue
        n = b[i + 1]
        if i + 2 + n > pos:
            continue
        a = struct.unpack_from("<d", b, i + 2)[0]
        c = struct.unpack_from("<d", b, i + 10)[0]
        if not (math.isfinite(a) and math.isfinite(c)) or abs(a) > _BOUND or abs(c) > _BOUND:
            continue
        if b[i + 9] not in (0x3F, 0xBF, 0x40, 0xC0, 0x00) or b[i + 17] not in (
            0x3F,
            0xBF,
            0x40,
            0xC0,
            0x00,
        ):
            continue
        tail = b[i + 18 : i + 2 + n]
        if tail[:1] not in (b"\x80", b"\x88") or tail[1:2] != b"\x00":
            continue
        return a, c, n, tail
    return None


def _attach(n: int, tail: bytes) -> int | None:
    if n == 0x13:  # no rectangle record in the field: layer fractions on all 934 oracle objects
        return 0
    if len(tail) < 6 or tail[3:5] != b"\x00\x00":
        return None
    return tail[5] & 3 if tail[5] & 0xCC == 0 or tail[5] in (0x20, 0x21, 0x22) else None


def _size_and_rotation(b: bytes, name_end: int) -> tuple[tuple[int, int] | None, int | None]:
    m = _SIZE.search(b, name_end, name_end + _SIZE_WINDOW)
    if m is None or len(m.group(2)) != m.group(1)[0]:
        return None, None
    n, raw = m.group(1)[0], m.group(2)
    size = struct.unpack("<HH", raw) if n == 4 else struct.unpack("<HB", raw)
    body = _BODY.search(b, name_end, m.start())
    rotation: int | None = None
    if body is not None:
        rot = body.group(1) or body.group(2)
        rotation = struct.unpack("<H", rot)[0] if rot else 0
    return (int(size[0]), int(size[1])), rotation


def text_placement(b: bytes, pos: int, name_len: int) -> Placement | None:
    """The placement of the object whose name header is at ``pos`` (module docstring), or ``None``.

    ``None`` for no field or an unknown attach flag.
    """
    found = _field(b, pos)
    if found is None:
        return None
    a, c, n, tail = found
    attach = _attach(n, tail)
    if attach not in (0, 1, 2):
        return None
    name_end = pos + 2 + b[pos + 1] + 2 + name_len
    size, rotation = _size_and_rotation(b, name_end)
    m = _ANCHOR.search(b, name_end, name_end + _ANCHOR_WINDOW)
    corner = _top_left(b, name_end)
    return Placement(
        attach,
        a,
        c,
        rotation,
        size,
        m.group(1)[0] if m else None,
        corner,
        _anchor_code(b, name_end),
    )


def _top_left(b: bytes, name_end: int) -> bool | None:
    """Whether Origin's ``anchor`` of the object is 1 (top-left): the field names the box's corner.

    F-360. After the text-box style run an object either has no further field (anchor 1, Origin's
    default) or ``86 01 <code>``: ``06`` is anchor 4 (the field is the top-centre), ``0e`` anchor 6
    (the bottom-centre), ``08`` anchor 3, ``80`` anchor 0. ``None`` when the run is not found.
    """
    j = b.find(_STYLE_RUN, name_end, name_end + _STYLE_WINDOW)
    if j < 0:
        return None
    return b[j + len(_STYLE_RUN) : j + len(_STYLE_RUN) + 2] != bytes([0x86, 0x01])


_ANCHOR_CODES = {0x06: 4, 0x0E: 6}  # the codes F-360 proved: 4 = top-centre, 6 = bottom-centre


def _anchor_code(b: bytes, name_end: int) -> int | None:
    """Origin's ``anchor`` of the object where the file proves it (F-360, F-365): 1 (no field after
    the style run), 4 or 6. ``None`` for anchor 0 and 3 (mixed, unproven) or a run not found."""
    j = b.find(_STYLE_RUN, name_end, name_end + _STYLE_WINDOW)
    if j < 0:
        return None
    tail = b[j + len(_STYLE_RUN) : j + len(_STYLE_RUN) + 3]
    if tail[:2] != bytes([0x86, 0x01]):
        return 1
    return _ANCHOR_CODES.get(tail[2]) if len(tail) == 3 else None


def left_anchored(p: Placement, legend: bool) -> bool:
    """Whether the position field of ``p`` names the box's left edge (the anchor-byte census)."""
    return p.anchor in (_LEFT_LEGEND if legend else _LEFT_TEXT)
