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

Fail closed: any header that does not parse, a tag or length byte outside the shapes above, a zero
or implausible size, or a size SMALLER than a layer frame it must contain returns ``None``. A header
form this does not recognise (three pages of the corpus have a length byte ``0x0b``) is not read.

Pure library: bytes in, a dict out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.figure_geometry import opju_page_size

__all__ = ["assign_page_sizes", "opju_page_size_record", "page_dims"]

_NAME_CAP = 24  # a longer name is cut to this many bytes and a NUL
_LONG_NAME_L = 0x27
_PAYLOAD_LENS = (0x0C, 0x0F)
_MAX_SIDE = 65535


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


def opju_page_size_record(
    b: bytes, page_start: int, frames: list[tuple[int, int, int, int]] | None = None
) -> dict[str, int] | None:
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
    w, h = struct.unpack_from("<2H", b, payload + 8)
    if not 0 < w <= _MAX_SIDE or not 0 < h <= _MAX_SIDE:
        return None
    for left, top, right, bottom in frames or ():
        if right > w or bottom > h or left < 0 or top < 0:
            return None  # a frame outside the page: the size is not this page's
    return {"width": int(w), "height": int(h)}


def page_dims(
    b: bytes, page_start: int, frame: Sequence[int] | tuple[int, ...] | None
) -> tuple[int, int] | None:
    """The page's ``(width, height)`` for one layer whose frame is ``frame`` (or ``None``)."""
    frames = [(frame[0], frame[1], frame[2], frame[3])] if frame else None
    size = opju_page_size_record(b, page_start, frames)
    return (size["width"], size["height"]) if size else None


def assign_page_sizes(figures: list[dict[str, Any]], b: bytes, starts: Sequence[int]) -> None:
    """Set ``page`` on every figure from its page's own record, checked against every frame of
    the page; the old scan (``figure_geometry.opju_page_size``) stays as the fallback for a header
    this does not read. Pops the internal ``_page_idx`` key."""
    frames: dict[int, list[tuple[int, int, int, int]]] = {}
    for f in figures:
        fr = f.get("frame")
        if fr and f["_page_idx"] >= 0:
            frames.setdefault(f["_page_idx"], []).append(
                (fr["left"], fr["top"], fr["right"], fr["bottom"])
            )
    for f in figures:
        pi = f.pop("_page_idx")
        f["page"] = (
            (
                opju_page_size_record(b, starts[pi], frames.get(pi, []))
                or opju_page_size(b, starts[pi], frames.get(pi, []))
            )
            if pi >= 0
            else None
        )
