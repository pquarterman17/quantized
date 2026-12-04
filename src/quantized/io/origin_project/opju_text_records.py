"""The Text, Legend and title objects of a .opju layer, from their unpacked records (F-440 to
F-449).

Pure library: bytes in, records out. ``opju_text_marks`` decides what is drawn.

**Unpack first.** A text object is two run-length packed blocks (``opju_blocks.rle_expand``), each
introduced by ``80 <clen varint>``, then its text: a HEADER of 133, 137, 138, 155, 159 or 161 bytes
(the drawn-object header of ``opju_shape_records``, object type 0), one ``00`` byte, a BODY of 103
bytes (after the short headers) or 111 (after the long ones), and the text as ``<tlen> <text> 00``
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

Strict on every length: a header that is not one of those sizes, a body that is not 103 / 111
bytes, a name that is not an identifier, or a text that is not a valid string reads as nothing.
"""

from __future__ import annotations

import math
import struct
import unicodedata
from typing import Any, NamedTuple

from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, ocolor_to_rgb
from quantized.io.origin_project.opju_shape_records import object_blocks
from quantized.io.origin_project.opju_text_colour import inline_colour

__all__ = ["TextRecord", "layer_text_pt", "record_at", "text_look", "text_records"]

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


def text_look(r: TextRecord) -> dict[str, Any]:
    """What the record says about how its text looks: ``font`` in POINTS OF THE PAGE (F-471) and
    ``color`` as ``#RRGGBB`` when the object is not black (falcon's "Delay = 6 h" stores palette
    index 1: red, as Origin's picture shows it). Each key is there only when the
    record states it (a font of 0 is "not stated"; an ocolor that is auto, black or not a colour
    reads nothing).

    The unit is proven against Origin's own read-back: over the 1,126 single-line, unrotated text
    objects of single-layer pages the box height Origin reports (``page_size_oracle``, page units
    over ``resx``, times 72) is 1.163 x the font + 0.07 points (correlation 0.956), the line height
    of an Arial-like face (1.15 x). A font in 1/10 pt or in pixels would not fit that line.
    """
    out: dict[str, Any] = {}
    if r.font > 0:
        out["font"] = r.font
    kind = r.colour >> 24
    # the disk form: kind 0 a 0-based classic palette index (0 black, 1 red, as a curve's colour),
    # kind 1 a direct COLORREF; anything else is not a colour
    rgb = (
        ORIGIN_PALETTE[r.colour]
        if kind == 0 and r.colour < len(ORIGIN_PALETTE)
        else ocolor_to_rgb(r.colour)
        if kind == 1
        else None
    )
    # a colour written in the text itself is the one Origin draws (F-534)
    rgb = inline_colour(r.text) or rgb
    if rgb is not None and rgb != "#000000":
        out["color"] = rgb
    return out


_TITLE_KEYS = {"XB": "x_title", "YL": "y_title", "YR": "y2_title", "Legend": "legend"}


def layer_text_pt(b: bytes, start: int, end: int) -> dict[str, dict[str, int]]:
    """``{"text_pt": {...}}`` for a layer window (F-471): the font size, in points of the page, of
    each axis title (``x_title`` the bottom ``XB``, ``y_title`` the left ``YL``, ``y2_title`` the
    right ``YR``) and of the ``legend``. A key is there only when the layer holds exactly one
    visible object of that name whose record states a size (a size of 0 is "not stated"); the
    result is empty, not ``{"text_pt": {}}``, when no key is. With no ``Legend`` object, a single
    ``Text`` object adopted as the legend (``opju_legend_names``, F-640) sizes the ``legend``."""
    from quantized.io.origin_project.opju_figure_text import _object_headers
    from quantized.io.origin_project.opju_legend_names import adopted_legends

    seen: dict[str, list[TextRecord]] = {}
    records = text_records(b, start, end)
    for r in records:
        if r.name in _TITLE_KEYS:
            seen.setdefault(r.name, []).append(r)
    if "Legend" not in seen:
        found = adopted_legends(_object_headers(b, start, end), records)
        if len(found) == 1:
            seen["Legend"] = [found[0][1]]
    out = {
        _TITLE_KEYS[n]: rs[0].font
        for n, rs in seen.items()
        if len(rs) == 1 and rs[0].font > 0 and not rs[0].hidden
    }
    return {"text_pt": out} if out else {}


def record_at(records: list[TextRecord], pos: int, name: str) -> TextRecord | None:
    """The record whose packed header block holds the name header at ``pos`` and bears ``name``."""
    for r in records:
        if r.start <= pos < r.end and r.name == name:
            return r
    return None
