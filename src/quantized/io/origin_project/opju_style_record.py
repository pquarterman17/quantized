"""The curve record of an ``.opju``: ONE reader, the packing's own (ledger F-580).

A curve's style record is an ordinary packed object, the one every other object of the file
uses (``opju_blocks.rle_expand``)::

    80 <clen: varint> <clen bytes of tokens>      the tokens open with  01 01  then  80 01|03 <id>

``rle_expand`` expands it EXACTLY: to 519 bytes, or to 515 for a build of 2019 and before (the same
515 / 519 split as in ``.opj``, whose record is the same fixed layout: ``curve_style_color``).
12,768 of the 13,000 curve tokens of the public corpus do; the others lie inside LZ4-packed
blocks.

Until this module the record was rebuilt by a chunk grammar that approximated the packing (a tag,
a length, a payload, and for a run of zeros the NEXT byte as a literal length). It is the same data
read wrongly in the places where the packing has more tokens than the grammar: a run of three
equal bytes, ``cc cc cc``, is ONE token (``c0 cc``), and after a run of zeros another token may
follow. Compared record by record the exact reading changed one thing, 348 line colours:
``0x810101XX`` was never a placeholder, it is the packed grey ``#XXXXXX`` (three equal bytes, then
``01``: the colour field ``0x01XXXXXX``, a direct RGB), and the "increment placeholder"
``0x81010151`` is simply ``#515151``, the first colour of Origin's list (F-580).

The length is in front of the stream, so nothing is walked blind: the varint ends 3 bytes before
the id chunk (``tag_pos``), and only a stream that is consumed exactly and expands to 515 or 519
bytes is a record. A stream that is not (a block LZ4 copied half of, an object of another kind)
is NO record, never a partial one: a reconstruction with an unreached zero region misreads
palette black.

Pure library: bytes in, bytes out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import rle_expand

__all__ = ["RECORD_LEN", "SHORT_RECORD_LEN", "opju_style_record", "packed_extent"]

RECORD_LEN = 519  # the .opj curve-anchor record length
SHORT_RECORD_LEN = 515  # a build of 2019 and before: every style field lies before offset 492
_MIN_CLEN, _MAX_CLEN = 30, 1000  # a record's tokens: never fewer than a name, never a page


def packed_extent(b: bytes, tag_pos: int) -> tuple[int, int] | None:
    """``(offset of the first token, token count)`` of the packed object whose id chunk
    (``80 01|03 <id>``) starts at ``tag_pos``, or ``None`` when no object frames it.

    The stream opens with ``01 01`` (two bytes before the chunk), and ``80 <clen>`` leads it: the
    varint is one byte for 30 to 127 and two for 128 to 1000 (``<lo | 0x80> <hi>``, ``hi`` below
    8), so the byte in front of the stream tells them apart.
    """
    if tag_pos < 4 or tag_pos > len(b):
        return None
    last = b[tag_pos - 3]
    if last < 8 and tag_pos >= 5 and b[tag_pos - 4] >= 0x80 and b[tag_pos - 5] == 0x80:
        clen = (b[tag_pos - 4] & 0x7F) | (last << 7)
    elif last >= _MIN_CLEN and b[tag_pos - 4] == 0x80:
        clen = last
    else:
        return None
    if not _MIN_CLEN <= clen <= _MAX_CLEN:
        return None
    return tag_pos - 2, clen


def opju_style_record(b: bytes, tag_pos: int) -> bytes | None:
    """The 519-byte curve-anchor record whose id chunk (``80 01/03 <id>``) starts at ``tag_pos``
    (a 515-byte one is padded with zeros to it), or ``None`` unless the packed object that holds
    it expands to exactly 519 or 515 bytes."""
    extent = packed_extent(b, tag_pos)
    if extent is None:
        return None
    start, clen = extent
    rec = rle_expand(b, start, clen, RECORD_LEN)
    if rec is None or len(rec) not in (RECORD_LEN, SHORT_RECORD_LEN):
        return None
    return rec if len(rec) == RECORD_LEN else rec + bytes(RECORD_LEN - len(rec))
