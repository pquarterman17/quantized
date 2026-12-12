"""The LZ4-packed object attachments of an ``.opju``, unpacked once at the container level (F-583).

A page that is too large for one record is stored as an LZ4 attachment::

    <name> 05 01 <n: varint> 00 <size: u32 LE> <LZ4 block: n - 4 bytes>

(the same frame ``opju_records`` reads the string heaps of a Text & Numeric column from, named
``#_MSER_STRINGS_PSET``). The object attachment is named ``_SEPD`` and holds the whole saved
window of an embedded graph, the ``FitLine`` / ``Residual`` pages of a fit report: its
layers, curve records, text objects and legends. A pattern search over the raw file meets such an
object half copied, because LZ4 writes a repeated run as a ``<offset> <length>`` match instead of
its bytes: 232 of the public corpus's curve tokens do not expand, and 37 read "by luck" gave line
widths of 57.9 pt and symbol shapes that were not the plot's.

:func:`unpack_objects` splices the decoded bytes in the place of the compressed ones, so every
reader that searches the file sees the objects plain, in the order the page stands at, and the
page assignment, which works on offsets, stays what it was (the block lies inside its host's
span, and its content takes the block's place). Only a block that decodes to exactly the size it
states is spliced, so an unreadable one stays as it was.

Pure library: bytes in, bytes out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import lz4_block
from quantized.io.origin_project.opju_memo import on_scope_end

__all__ = ["OBJECT_NAME", "object_blocks", "unpack_objects", "unpacked_blocks"]

OBJECT_NAME = b"_SEPD\x05\x01"
_MAX_SIZE = 64 << 20  # an object attachment is a page, never a data heap
_RATIO = 255  # LZ4 cannot expand a byte into more than about 255

# (the file bytes, what unpack_objects made of them, where each block now stands in that)
_last: tuple[bytes, bytes, list[tuple[int, int, bytes]]] | None = None


def _reset() -> None:
    global _last
    _last = None


on_scope_end(_reset)


def _varint(b: bytes, p: int) -> tuple[int, int] | None:
    value = shift = 0
    while p < len(b) and shift < 35:
        c = b[p]
        p += 1
        value |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return value, p
    return None


def object_blocks(b: bytes) -> list[tuple[int, int, bytes]]:
    """Every ``_SEPD`` attachment of ``b`` that decodes to the size it states, as ``(offset of its
    LZ4 data, offset just past it, the decoded bytes)`` in file order."""
    out: list[tuple[int, int, bytes]] = []
    pos = 0
    while (at := b.find(OBJECT_NAME, pos)) >= 0:
        pos = at + len(OBJECT_NAME)
        head = _varint(b, pos)
        if head is None:
            continue
        n, q = head
        if n < 8 or q + 1 + n > len(b) or b[q] != 0:
            continue
        size = int.from_bytes(b[q + 1 : q + 5], "little")
        if not 16 <= size <= min(_MAX_SIZE, _RATIO * (n - 4)):
            continue
        raw = lz4_block(b[q + 5 : q + 1 + n], size)
        if raw is not None:
            out.append((q + 5, q + 1 + n, raw))
            pos = q + 1 + n
    return out


def unpack_objects(b: bytes) -> bytes:
    """``b`` with each readable ``_SEPD`` attachment replaced by its decoded bytes (``b`` itself
    when it has none). Memoised for the last ``b``: the answer depends on ``b`` alone."""
    global _last
    if _last is not None and b is _last[1]:
        return b  # already unpacked: its frames still stand, and decode to nothing a second time
    if _last is not None and _last[0] is b:
        return _last[1]
    blocks = object_blocks(b)
    if not blocks:
        return b
    parts: list[bytes] = []
    spans: list[tuple[int, int, bytes]] = []
    cursor = at = 0
    for start, end, raw in blocks:
        parts.append(b[cursor:start])
        at += start - cursor
        spans.append((at, at + len(raw), raw))
        parts.append(raw)
        at += len(raw)
        cursor = end
    parts.append(b[cursor:])
    out = b"".join(parts)
    _last = (b, out, spans)
    return out


def unpacked_blocks(b: bytes) -> list[tuple[int, int, bytes]]:
    """The blocks a reader of ``b`` sees as one unpacked object each: :func:`object_blocks` of a
    file as stored, and, for the bytes :func:`unpack_objects` returned, the places the decoded
    blocks now stand at (``(offset, offset past it, the decoded bytes)`` in ``b``). The readers
    that unpack a page themselves (``opju_packed_page``, ``opju_packed_layer``,
    ``opju_packed_token``) therefore read a spliced file exactly as they read the stored one."""
    if _last is not None and b is _last[1]:
        return _last[2]
    return object_blocks(b)
