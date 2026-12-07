"""The page size of a ``.opju`` graph page, read from its own window header (F-371, F-372).

A page's header is the ``.opj`` window header (``figure_geometry.opj_page_size``), packed with the
run-length codec of ``opju_blocks.rle_expand``::

    0a [00] 80 <clen:varint> <clen bytes of tokens>

Expanded, every field sits where ``.opj`` has it: the NUL-padded name in bytes 2 to 26, the page's
``(width, height)`` as a u16 LE pair at 35, and the window's kind in the byte at 50. The stream is
consumed exactly by its ``clen``, and over the 2,357 headers of the corpus it always is: 2,024
expand to 195 bytes and 333 to 199. (F-356 read the same pair through two literal shapes, whose
"tag" and "length byte" are the token of the name's zero padding and the next literal count. Any
header with a zero or a repeated byte in the wrong place fell outside them.)

**Which header is a page (F-371).** A WORKBOOK has the same header, where the pair is the window's
size on the screen (1920 x 1080, 1024 x 768, 2560 x 1440, 1366 x 768 in the corpus), and a graph
embedded in a workbook is attributed to it. The size is read only when both tests say it is a page:

* the layer table calls it a graph page (``_graph_page``, from ``LayerPages.is_graph_page``);
* the kind byte has ``0x40`` clear: 2,308 of 2,308 graph pages against 48 workbook headers with it
  set. Two of those 48 are workbooks the layer table calls graph pages, so both tests are needed.

**The resolution (F-470).** The same header holds the page's resolution as a u16 pair at 87 (x) and
89 (y), in pixels per inch: ``width / resx`` is the page's true width in inches. Against Origin's
own ``page.resx`` / ``page.resy`` / ``page.width`` / ``page.height`` (the page oracle, read back
from a loaded copy of each project) the pair at 87 equals Origin's on 1,991 of 1,991 graph pages
whose header the reader reaches (1,986 at 600, 5 at 720), the size at 35 on the same 1,991. The 339
pages left over are ones whose header is never reached (they have no size either). A resolution
outside 72 to 4,800 or a pair that disagrees reads as no resolution, and the page keeps its size
without ``resx`` / ``resy``: nothing downstream may then claim a physical size.

A frame outside the page is no reason to refuse the size: a layer may stand off its page (F-370).
Fail closed: a header that does not expand exactly, is shorter than 195 bytes, has no NUL in its
name field or has a zero side reads ``None``. There is no scan for a plausible pair.

Pure library: bytes in, a dict out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.figure_geometry import layer_off_page
from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = ["assign_page_sizes", "opju_page_size_record", "page_dims", "window_header"]

_NAME = slice(2, 27)
_SIZE_AT = 35  # the `.opj` window header's own offset
_KIND_AT = 50
_RES_AT = 87  # u16 resx, u16 resy (pixels per inch)
_RES_RANGE = (72, 4800)
_WORKBOOK = 0x40
_MIN_LEN, _LIMIT = 195, 512


def window_header(b: bytes, start: int) -> bytes | None:
    """The expanded window header whose ``0a`` lead is at ``start`` (module docstring), or
    ``None``."""
    lead = b[start : start + 5]
    if len(lead) < 5 or lead[0] != 0x0A:
        return None
    i = 2 if lead[1] == 0x00 else 1
    if lead[i] != 0x80:
        return None
    clen, at = lead[i + 1], start + i + 2
    if clen & 0x80:  # a two-byte varint: 128 to 255
        if b[at : at + 1] != b"\x01":
            return None
        at += 1
    head = rle_expand(b, at, clen, _LIMIT)
    if head is None or len(head) < _MIN_LEN or head[:2] != b"\x00\x00" or 0 not in head[_NAME]:
        return None
    return head


def opju_page_size_record(b: bytes, page_start: int) -> dict[str, int] | None:
    """The page's ``{"width", "height"}`` in page units (module docstring), or ``None``."""
    head = window_header(b, page_start)
    if head is None or head[_KIND_AT] & _WORKBOOK:
        return None
    w, h = struct.unpack_from("<2H", head, _SIZE_AT)
    if not (w and h):
        return None
    out = {"width": int(w), "height": int(h)}
    rx, ry = struct.unpack_from("<2H", head, _RES_AT)
    if rx == ry and _RES_RANGE[0] <= rx <= _RES_RANGE[1]:
        out["resx"] = out["resy"] = int(rx)
    return out


def page_dims(b: bytes, page_start: int) -> tuple[int, int] | None:
    """The page's ``(width, height)`` from its own record (a caller reads it for a graph page
    only: module docstring), or ``None``."""
    size = opju_page_size_record(b, page_start)
    return (size["width"], size["height"]) if size else None


def assign_page_sizes(figures: list[dict[str, Any]], b: bytes, starts: Sequence[int]) -> None:
    """Set ``page`` on every figure from its graph page's own header (module docstring) and
    ``off_page`` on every layer that lies wholly outside it (F-370). Pops the internal
    ``_page_idx`` and ``_graph_page`` keys."""
    for f in figures:
        pi = f.pop("_page_idx")
        graph = f.pop("_graph_page", True)
        size = opju_page_size_record(b, starts[pi]) if pi >= 0 and graph else None
        f["page"] = size
        fr = f.get("frame")
        if fr and layer_off_page(
            (fr["left"], fr["top"], fr["right"], fr["bottom"]),
            (size["width"], size["height"]) if size else None,
        ):
            f["off_page"] = True
