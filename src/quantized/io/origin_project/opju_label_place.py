"""Where a column's label record sits: after its property block (F-510).

A column's property block is ``80 <clen> <tokens>``, 519 unpacked bytes (515 in an older build)
starting ``10``. Its label record (``<varint length><packed tokens>``, unpacking to
``<long name>\\r\\n<unit>\\r\\n<comment><NUL>``) follows it at a FIXED place, in one of three shapes
that the whole corpus uses for a column without a storage blob (21,626 of 35,892 blocks):

=================  ===========================================================================
after the block    the record starts
=================  ===========================================================================
``00``             at +1
``01 00 0a``       at +3 (an empty label ``02 01 00``)
``<80+k> 01 00 0a``  at +4 (``9a 01 00 0a`` in a Text & Numeric column)
=================  ===========================================================================

``windows_opju._find_label`` used to look for ANY label-shaped record between two markers and,
to stay clear of the storage blobs, accepted a bare long name only when it began with a letter.
So a column titled "25-0", "2" or "10" (a temperature, a frequency) lost its label. At the fixed
place no such filter is needed: whatever text the record unpacks to IS the label, and an empty one
is "no label", not a cue to keep searching into a blob.

A column whose block is followed by a blob, or a file with no 519-byte block (older forms), has no
fixed place here: the caller keeps its scan. Pure library: bytes in, text out.
"""

from __future__ import annotations

import re
from bisect import bisect_right

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_memo import last_call

__all__ = ["parse_label_record", "property_blocks", "structural_label"]

_MAX_LABEL = 1 << 16  # the longest unpacked label read (a label is <= 4096 packed bytes)
_BLOCK = 519
_SIZES = (515, 519)  # the older build writes 4 bytes less (1,370 + 388 blocks of the corpus)
# the block's first token is a literal run that starts with the 0x10 byte: `01 10` when the bytes
# after it are zeros, `07 10 01 00 ..` when they are not (20 and 31 blocks of one corpus project)
_LEAD = re.compile(rb"\x80(?:[\x10-\x7f]|[\x80-\xff][\x01-\x7f])[\x01-\x7f]\x10", re.DOTALL)


def parse_label_record(b: bytes, p: int, fields: bool = False) -> bytes | None:
    """One label record at ``p``: ``<LEB128 length><tokens>``, the ``length``
    bytes being a run-length packed block (``opju_blocks.rle_expand``) whose
    UNPACKED bytes are ``<text><NUL>``.

    The label is read from its unpacked bytes. The tokens are not all
    literals: three equal characters in a row ("2000", "III", "...", the
    ``0`` of "mu = -0.000000") pack as ``c0|k <fill>``, which a reader that
    walks literal chunks only never matches, so that column lost its whole
    label (``Mott_Schottky`` columns F, J and N: 2000, 3000 and 4000 Hz).
    A literal chunk is at most 127 bytes, so a >127-byte label has a 2-byte
    varint length and 127-byte chunks (``long_comment.opju``: ``e8 05`` =
    744, chunks 127x5 + 103, text 737); the unpacker reads both.

    A zero-run token puts a NUL INSIDE the text, which no label holds (the
    caller's control-character rule then rejects the record).

    ``fields``: at a record's fixed place the length may also cover the next, empty fields (below);
    a scan over arbitrary offsets does not allow that (it would read binary as a label)."""
    if p >= len(b):
        return None
    length = b[p]
    off = 1
    if length & 0x80:  # LEB128 continuation bit -> 2-byte varint
        if p + 2 > len(b):
            return None
        length = (length & 0x7F) | (b[p + 1] << 7)
        off = 2
        if length <= 0x7F or length > 4096:  # a real 2-byte varint is >127
            return None
    elif length < 2:
        return None
    if p + off + length > len(b):
        return None
    data = rle_expand(b, p + off, length, _MAX_LABEL)
    if not data or data[-1] != 0:
        return None
    # The text ends at its NUL. The record's length can also cover the next fields when they are
    # empty (`0a 00`: tag, length 0; "Leff\r\nmm", NUL, `0a 00` sit under one length of 12), so a
    # rest of only NUL and newline bytes is no part of the label. Any other byte after the NUL
    # means this is not a label record.
    nul = data.index(0)
    if nul != len(data) - 1 and (not fields or data[nul + 1 :].strip(b"\x00\x0a")):
        return None
    return data[:nul]


@last_call
def property_blocks(b: bytes) -> list[tuple[int, int]]:
    """``(token start, end)`` of every column property block of ``b``, in file order."""
    out: list[tuple[int, int]] = []
    cursor = 0
    for m in _LEAD.finditer(b):
        s = m.start()
        if s < cursor:
            continue
        tokens = s + 2 if b[s + 1] < 0x80 else s + 3
        clen = b[s + 1] if tokens == s + 2 else (b[s + 1] & 0x7F) | (b[s + 2] << 7)
        raw = rle_expand(b, tokens, clen, _BLOCK)
        if raw is None or len(raw) not in _SIZES or raw[0] != 0x10:
            continue
        out.append((tokens, tokens + clen))
        cursor = tokens + clen
    return out


def _decode(text: bytes) -> str | None:
    for enc in ("utf-8", "latin1"):
        try:
            s = text.decode(enc)
        except UnicodeDecodeError:
            continue
        if any(ord(c) < 0x20 and c not in "\t\r\n" for c in s):
            return None
        return s
    return None


def structural_label(b: bytes, pos: int, name: str | None = None) -> str | None:
    """The label of the column whose property block holds offset ``pos``: its text (``""`` when the
    column has none), or ``None`` when the record is not at one of the fixed places (the caller
    searches then).

    ``name`` is the short name the caller expects the column to have. The positional reader maps a
    column to the N-th marker after its book's anchor, which can land in ANOTHER book's block (a
    link table's ``Table56`` took the label of an unrelated book's column A, hidden until a digit-
    first label could be read); a block that names another column says nothing (``""``).
    """
    blocks = property_blocks(b)
    i = bisect_right(blocks, (pos, len(b))) - 1
    if i < 0 or not blocks[i][0] <= pos < blocks[i][1]:
        return None
    end = blocks[i][1]
    if name is not None and not _is_column(b, blocks[i], name):
        return ""
    head = b[end : end + 4]
    if head[:3] == b"\x00\x00\x00":
        return ""  # the column has no label record at all
    if head[:1] == b"\x00":
        q = end + 1
    elif head[:3] == b"\x01\x00\x0a":
        q = end + 3
    elif head[:1] >= b"\x80" and head[1:4] == b"\x01\x00\x0a":
        q = end + 4
    else:
        q = _after_blob(b, end)
        if q < 0:
            return None
    text = parse_label_record(b, q, fields=True)
    if text is None:
        return None
    return _decode(text)


def _is_column(b: bytes, block: tuple[int, int], name: str) -> bool:
    """Does the property block name column ``name`` (offset 18, cut at 11 characters)?"""
    raw = rle_expand(b, block[0], block[1] - block[0], _BLOCK)
    if raw is None:
        return False
    stop = raw.find(b"\x00", 18)
    short = raw[18:stop].decode("latin1") if stop > 18 else ""
    return short == name or (len(short) >= 11 and name.startswith(short))


def _after_blob(b: bytes, end: int) -> int:
    """Where the label record starts when a storage blob sits between the property block and it:
    ``<varint n><n bytes, the first 01>`` (``01 0b SYSTEM ..``, ``01 07 TREE ..``), then ``0a``,
    then the record. ``-1`` when the bytes are not that shape."""
    n = shift = 0
    p = end
    while p < min(end + 3, len(b)):
        c = b[p]
        p += 1
        n |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            break
    else:
        return -1
    if not 2 <= n <= 4096 or p + n >= len(b) or b[p] != 0x01 or b[p + n] != 0x0A:
        return -1
    return p + n + 1
