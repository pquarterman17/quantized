"""Layer-frame and page geometry for Origin graph windows (§13.2 #7).

A graph *page* has a size in "page units"; each *layer* (panel) occupies a
frame rect on it. Both containers store the same quantities, in the same
units the annotation/legend object boxes use (``annotation_marks``), so
frame + page size place every panel of a multi-panel window and every
positioned object — the full faithful-layout geometry chain.

**`.opj` (CPYA)** — solved 2026-07-06 against the live-COM
``layer_geometry.json`` oracle (``export_layer_geometry.py``):

* layer frame: u16 LE quad at layer-continuation payload offsets
  **113/115/117/119** = (left, top, right, bottom) page units — 41/44
  oracle layers exact (the 3 misses are Moke's LINKED composite layers
  where COM itself reports out-of-page link-mode values);
* page size: u16 LE (width, height) pair at window-header payload offset
  **35** — 39/39 oracle windows exact.

**`.opju` (CPYUA)**:

* layer frame: the marker ``12 00 20 22`` within ~300 bytes after the
  layer's axis-record anchor, immediately followed by the same u16 quad —
  30/30 oracle layers exact where the marker exists; absent on some
  composite/embedded layers (fail-closed ``None``);
* page size: the same window header, run-length packed, so the pair is at
  the same offset once it is expanded (``opju_page_record``).

**A frame edge may be negative (F-370).** Origin lets a layer be dragged off the page, and the
quad is a signed 16-bit value read as unsigned: a right edge of 65,150 is -386, a layer wholly left
of the page. Read unsigned, such a layer became a panel and (its frame lying outside every page
size) its page was refused. ``signed_quad`` reads the sign only where it is proven: the page size is
known and under 32,768 (a page wider than that holds real edges above 32,767: ``Graph28`` of
PerceivedRiskandPrediction is 58,218 wide, its layers at 33,790 to 57,407) and no edge lies more
than one page span left of or above the page (a unit-3 layer of one corpus project reads
-32,597 there and is plainly no page-unit frame). Otherwise the quad stays as read before. Origin's
``layer.left`` / ``.top`` / ``.width`` / ``.height`` equal the signed edges on every one of the 6
layers with a negative edge that decode. ``layer_off_page`` says when a layer is wholly outside
the page.

Pure leaf: bytes in → ints out.
"""

from __future__ import annotations

import struct

from quantized.io.origin_project.opju_sparse import expand_sparse

__all__ = [
    "opj_layer_frame",
    "opj_page_size",
    "opju_anchor_has_length_prefix",
    "opju_layer_frame",
    "layer_off_page",
    "signed_quad",
]

_OPJ_FRAME_OFFSET = 113
_OPJ_PAGE_SIZE_OFFSET = 35
_OPJ_PAGE_RES_OFFSET = 87  # u16 page units per inch, X then Y (F-1529)
_OPJ_PAGE_RES_RANGE = (72, 4800)
_OPJU_FRAME_MARK = b"\x12\x00\x20\x22"
_OPJU_FRAME_SCAN = 300


def _plausible_quad(q: tuple[int, int, int, int]) -> bool:
    left, top, right, bottom = q
    return left < right and top < bottom


_SIGNED_LIMIT = 32768


def signed_quad(
    q: tuple[int, int, int, int], page: tuple[int, int] | None
) -> tuple[int, int, int, int]:
    """``q`` with its edges read as signed 16-bit values where that is proven (module
    docstring); otherwise ``q`` unchanged."""
    if page is None or max(page) >= _SIGNED_LIMIT:
        return q
    signed = (q[0] - 65536 if q[0] >= _SIGNED_LIMIT else q[0],
              q[1] - 65536 if q[1] >= _SIGNED_LIMIT else q[1],
              q[2] - 65536 if q[2] >= _SIGNED_LIMIT else q[2],
              q[3] - 65536 if q[3] >= _SIGNED_LIMIT else q[3])
    return q if min(signed) < -max(page) else signed


def layer_off_page(
    frame: tuple[int, int, int, int] | None, page: tuple[int, int] | None = None
) -> bool:
    """Whether a layer lies wholly outside the page (F-370): its right or bottom edge is not
    positive, or, when the page size is known, its left or top edge is not left of / above the
    page's far edge. A layer only PARTLY off the page is not off the page. ``False`` without a
    frame (never guessed)."""
    if frame is None:
        return False
    left, top, right, bottom = frame
    if right <= 0 or bottom <= 0:
        return True
    return page is not None and (left >= page[0] or top >= page[1])


def opj_layer_frame(
    layer_payload: bytes, page: tuple[int, int] | None = None
) -> tuple[int, int, int, int] | None:
    """The ``.opj`` layer frame quad ``(left, top, right, bottom)`` in page
    units, or ``None`` when missing/degenerate (older layer-block variants) —
    callers fall back to the fraction-pair position model."""
    if len(layer_payload) < _OPJ_FRAME_OFFSET + 8:
        return None
    quad = signed_quad(struct.unpack_from("<4H", layer_payload, _OPJ_FRAME_OFFSET), page)
    if not _plausible_quad(quad):
        return None
    return int(quad[0]), int(quad[1]), int(quad[2]), int(quad[3])


def opj_page_size(header_payload: bytes) -> dict[str, int] | None:
    """The graph page's (width, height) in page units from its window-header
    payload, or ``None`` when implausible — never guessed. ``resx`` / ``resy``,
    the page units per inch (the u16 pair at 87, as in an ``.opju`` header), are
    there only when the pair is equal and plausible: COM ``page.resx`` /
    ``page.resy`` of 271 ``.opj`` graph pages, all equal (F-1529)."""
    if len(header_payload) < _OPJ_PAGE_SIZE_OFFSET + 4:
        return None
    w, h = struct.unpack_from("<2H", header_payload, _OPJ_PAGE_SIZE_OFFSET)
    if not (200 <= w <= 60000 and 200 <= h <= 60000):
        return None
    out = {"width": int(w), "height": int(h)}
    if len(header_payload) >= _OPJ_PAGE_RES_OFFSET + 4:
        rx, ry = struct.unpack_from("<2H", header_payload, _OPJ_PAGE_RES_OFFSET)
        if rx == ry and _OPJ_PAGE_RES_RANGE[0] <= rx <= _OPJ_PAGE_RES_RANGE[1]:
            out["resx"] = out["resy"] = int(rx)
    return out


def _record_hands_over(b: bytes, end: int) -> bool:
    """Whether a record that ends at ``end`` is followed by another element:
    a ``0a`` frame header, or a length-prefixed ASCII name, at ``end`` or the
    one terminator byte after it."""
    for q in (end, end + 1):
        if q + 1 >= len(b):
            continue
        if b[q] == 0x0A and b[q + 1] in (0x00, 0x80, 0x81):
            return True
        n = b[q]
        if (
            1 <= n <= 64
            and q + 1 + n <= len(b)
            and all(0x20 <= c < 0x7F for c in b[q + 1 : q + 1 + n])
        ):
            return True
    return False


def opju_anchor_has_length_prefix(b: bytes, anchor: int) -> bool:
    """Whether the bytes before a layer anchor are its record-length varint.

    Every layer anchor Origin 2026b confirms (2,752 of them, across the whole
    axis oracle) follows its record-length varint (``b9 01``: continuation byte
    ``>= 0x80`` then a final byte ``1..0x7f``); a ``03 00 00 1f``/``5f`` that
    does not is a coincidental 4-byte match inside another block (an id table
    ``03 00 00 1f 03 00 00 20 ...``, a style block). Measured over every graph
    page in the corpus (3,422 anchors): all carry a 2-byte varint, value
    130..217; none is shorter, and none has a ``0a 00 <len>`` header.

    A record under 128 bytes would carry a 1-byte varint. Under flag ``80``
    (``0a 80 <len>``) it already satisfies the shape above; under flag ``00``
    (``0a 00 <len>``) it is accepted only when the length VALUE lands on
    another element (``_record_hands_over``), so a stray low byte before a
    coincidental match is not enough. The same extent test is NOT applied to
    the multi-byte form: it fails 379 of 3,873 real prefixed anchors on
    workbook/embedded pages, whose records end in other shapes, and would
    drop real layers (and shift the ordinals after them).

    Decides what the layer ordinal counts: a non-layer match is removed from
    the anchor list before any record is read or decoded."""
    if anchor < 2:
        return False
    if b[anchor - 2] >= 0x80 and 0 < b[anchor - 1] < 0x80:
        return True
    return (
        anchor >= 3
        and b[anchor - 3] == 0x0A
        and b[anchor - 2] == 0x00
        and 0 < b[anchor - 1] < 0x80
        and _record_hands_over(b, anchor + b[anchor - 1])
    )


def opju_layer_frame(
    b: bytes, anchor: int, end: int, page: tuple[int, int] | None = None
) -> tuple[int, int, int, int] | None:
    """The ``.opju`` layer frame quad for the axis record at ``anchor``, or
    ``None`` when the marker isn't in range (composite/embedded layers).

    The record is run-packed: a frame with three equal bytes in a row (zeros at the page's edge,
    ``01 01 01``) stores them as one token, so the eight bytes after the marker are no quad. Where they are
    none, the expanded record gives the frame at its ``.opj`` offset, 113, if the marker
    stands right before it (F-1666)."""
    j = b.find(_OPJU_FRAME_MARK, anchor, min(end, anchor + _OPJU_FRAME_SCAN))
    if j < 0 or j + 4 + 8 > len(b):
        return None
    quad = signed_quad(struct.unpack_from("<4H", b, j + 4), page)
    if not _plausible_quad(quad):
        whole = expand_sparse(b, anchor, _OPJ_FRAME_OFFSET + 8)
        if whole is None or whole[:_OPJ_FRAME_OFFSET][-4:] != _OPJU_FRAME_MARK:
            return None
        quad = signed_quad(struct.unpack_from("<4H", whole, _OPJ_FRAME_OFFSET), page)
    if not _plausible_quad(quad):
        return None
    return int(quad[0]), int(quad[1]), int(quad[2]), int(quad[3])
