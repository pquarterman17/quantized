"""The page size of a ``.opju`` graph page, read from its own header record (F-356).

``figure_geometry.opju_page_size`` scanned the first 80 bytes of a page for a unique u16 pair that
contains every layer frame. Every byte offset is a candidate there, so the unaligned pairs made the
set ambiguous and almost every 2026b page read ``None``. The size has a fixed place.

**The record (F-356).** A page header is ``0a [00] 80 <id> <L> 00 00 <name...>``: ``id`` is a
varint (one byte, or two when the first has bit 7 set) and ``L`` is the length of what follows the
two zero bytes up to the end of the 12-byte (or 15-byte) record field, less the field's own tag and
length byte. Two shapes:

* a name of at most 24 bytes: ``L = len(name) + 2`` and the name is followed by one tag byte
  (``0x80..0x9f``, a running count) and a length byte ``0x0c`` or ``0x0f``, then the payload;
* a longer name: the name is cut to its first 24 bytes and a NUL, ``L = 0x27``, and the 12-byte
  payload follows with no tag (the tag and length are absent).

The page's ``(width, height)`` are the u16 LE pair at payload offsets 8 and 10. Origin keeps the
same pair again a few bytes later (``85 04 <w> <h>`` or ``82 04 <w> <h>``) in most pages; that copy
is not needed.

Fail closed: any header that does not parse, a tag or length byte outside the shapes above, or a
zero or implausible size returns ``None``. A header form this does not recognise (a length byte
``0x0b``) is not read.

**Which header is a page (F-371).** The same field sits in the header of a WORKBOOK, where the pair
is the window's size on the screen (1920 x 1080, 1024 x 768, 2560 x 1440, 1366 x 768 in the
corpus), and a graph embedded in a workbook is attributed to that header. Its frames always lay
outside such a pair, which is all that kept it refused. Two things tell it apart, and the size is
read only when both agree it is a graph page:

* the header is a graph page's own (``_graph_page`` on the figure, from
  ``LayerPages.is_graph_page``);
* the record that follows the payload, ``84 <n> a 00 a 00 <flag>``, has ``flag & 0x40`` clear:
  ``0x10``, ``0x11``, ``0x12`` or ``0x01`` on 1,805 of 1,805 graph pages whose size is Origin's,
  ``0x50`` or ``0x51`` on all 9 workbook headers with a screen pair (one workbook is flagged a
  graph page by the layer table, so the first test alone is not enough).

A frame outside the page is then no reason to refuse the size, because a layer may stand partly or
wholly off its page (F-370).

Pure library: bytes in, a dict out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.figure_geometry import layer_off_page, opju_page_size

__all__ = ["assign_page_sizes", "opju_page_size_record", "page_dims"]

_NAME_CAP = 24  # a longer name is cut to this many bytes and a NUL
_LONG_NAME_L = 0x27
_PAYLOAD_LENS = (0x0C, 0x0F)
_MAX_SIDE = 65535
_WORKBOOK_FLAG = 0x40


def _name_start(b: bytes, page_start: int) -> tuple[int, int] | None:
    """``(L, offset of the first name byte)`` of the header at ``page_start``, or ``None``."""
    i = page_start
    if i + 8 > len(b) or b[i] != 0x0A:
        return None
    i += 1
    if b[i] == 0x00:
        i += 1
    if b[i] != 0x80:
        return None
    i += 1
    if b[i] & 0x80:  # a two-byte varint id
        i += 2
    else:
        i += 1
    if i + 3 > len(b) or b[i + 1] != 0x00 or b[i + 2] != 0x00:
        return None
    return b[i], i + 3


def opju_page_size_record(b: bytes, page_start: int) -> dict[str, int] | None:
    """The page's ``{"width", "height"}`` in page units (module docstring), or ``None``."""
    head = _name_start(b, page_start)
    if head is None:
        return None
    length, name = head
    if length == _LONG_NAME_L:
        if name + _NAME_CAP + 1 + 12 > len(b) or b[name + _NAME_CAP] != 0x00:
            return None
        payload = name + _NAME_CAP + 1
    else:
        end = name + length - 2
        if end + 2 > len(b) or not 0x80 <= b[end] <= 0x9F or b[end + 1] not in _PAYLOAD_LENS:
            return None
        payload = end + 2
    if payload + 12 > len(b):
        return None
    if b[payload + 12 : payload + 13] == b"\x84" and payload + 19 <= len(b):
        if b[payload + 18] & _WORKBOOK_FLAG:
            return None  # a workbook's window, not a page (module docstring)
    w, h = struct.unpack_from("<2H", b, payload + 8)
    if not 0 < w <= _MAX_SIDE or not 0 < h <= _MAX_SIDE:
        return None
    return {"width": int(w), "height": int(h)}


def page_dims(b: bytes, page_start: int) -> tuple[int, int] | None:
    """The page's ``(width, height)`` from its own record (a caller reads it for a graph page
    only: module docstring), or ``None``."""
    size = opju_page_size_record(b, page_start)
    return (size["width"], size["height"]) if size else None


def assign_page_sizes(figures: list[dict[str, Any]], b: bytes, starts: Sequence[int]) -> None:
    """Set ``page`` on every figure from its graph page's own record (module docstring) and
    ``off_page`` on every layer that lies wholly outside it (F-370). The old scan
    (``figure_geometry.opju_page_size``, which needs every frame inside the page) stays as the
    fallback for a header this does not read, over the layers that are not wholly off the page.
    Pops the internal ``_page_idx`` and ``_graph_page`` keys."""
    frames: dict[int, list[tuple[int, int, int, int]]] = {}
    for f in figures:
        fr = f.get("frame")
        if fr and f["_page_idx"] >= 0 and not layer_off_page(_quad(fr)):
            frames.setdefault(f["_page_idx"], []).append(_quad(fr))
    for f in figures:
        pi = f.pop("_page_idx")
        graph = f.pop("_graph_page", True)
        rec = opju_page_size_record(b, starts[pi]) if pi >= 0 and graph else None
        size = rec or (opju_page_size(b, starts[pi], frames.get(pi, [])) if pi >= 0 else None)
        f["page"] = size
        fr = f.get("frame")
        if fr and layer_off_page(_quad(fr), (size["width"], size["height"]) if size else None):
            f["off_page"] = True


def _quad(fr: dict[str, int]) -> tuple[int, int, int, int]:
    return (fr["left"], fr["top"], fr["right"], fr["bottom"])
