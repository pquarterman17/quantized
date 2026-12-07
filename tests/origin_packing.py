"""A packer for the ``.opju`` object grammar, the inverse of ``opju_blocks.rle_expand``.

Tests build a curve record the way Origin stores it: ``80 <clen varint> <tokens>``, where a run of
three or more zeros is ONE token (``0x80 | k``), a run of three or more equal bytes is ONE token
(``0xC0 | k``, the byte), and anything else is a literal run (``n`` then ``n`` bytes). The packer
is greedy and deterministic, so a record with ``cc cc cc`` in it is packed as ``c0 cc`` exactly as
the file does (the form the old chunk grammar misread, F-580).
"""

from __future__ import annotations

__all__ = ["TOKEN_TAG_POS", "curve_token", "pack_object", "pack_record", "pack_tokens"]


def pack_tokens(data: bytes) -> bytes:
    """The token stream of ``data``."""
    out = bytearray()
    lit = bytearray()

    def flush() -> None:
        while lit:
            chunk = lit[:127]
            del lit[:127]
            out.append(len(chunk))
            out.extend(chunk)

    i = 0
    while i < len(data):
        j = i
        while j < len(data) and data[j] == data[i] and j - i < 66:
            j += 1
        run = j - i
        if run >= 3:
            flush()
            if data[i] == 0:
                out.append(0x80 | (run - 3))
            else:
                out.extend((0xC0 | (run - 3), data[i]))
            i = j
        else:
            lit.append(data[i])
            i += 1
    flush()
    return bytes(out)


def _varint(n: int) -> bytes:
    out = bytearray()
    while True:
        low = n & 0x7F
        n >>= 7
        out.append(low | (0x80 if n else 0))
        if not n:
            return bytes(out)


def pack_object(data: bytes) -> tuple[bytes, int]:
    """``(blob, offset of the token stream)`` of the packed object ``80 <clen> <tokens>``."""
    tokens = pack_tokens(data)
    head = b"\x80" + _varint(len(tokens))
    return head + tokens, len(head)


def pack_record(record: bytes, *, prefix: bytes = b"") -> tuple[bytes, int]:
    """``(file bytes, tag_pos)`` of a curve record: ``prefix``, the packed object, and the offset
    of its id chunk (the two bytes after the stream's start, where the readers are pointed).

    The record must begin ``01`` as every stored one does, so that the stream opens ``01 01`` and
    the id chunk ``80 01|03 <id>`` follows (offsets 1 to 3 are zero, the id sits at 4).
    """
    blob, start = pack_object(record)
    return prefix + blob, len(prefix) + start + 2


TOKEN_TAG_POS = 5  # where a ``curve_token`` has its id chunk: ``80 lo 01`` + ``01 01`` + ``80``


def curve_token(y: int, x: int | None = None, *, pair: bytes = b"\x21\x61", plot: int = 0) -> bytes:
    """A curve token as the file stores it: the packed object of a 519-byte record that opens
    ``01``, holds the Y id at 4 and flag 9 at 6, and (``x`` given) the X column id at 35 with its
    designation ``pair`` at 37-38. Style data fills 130 bytes so the stream is 128 to 255 long,
    the range of every stored token (the form ``CURVE_TOKEN`` finds)."""
    rec = bytearray(519)
    rec[0] = 1
    rec[4:7] = y.to_bytes(2, "little") + b"\x09"
    if x is not None:
        rec[35:37] = x.to_bytes(2, "little")
        rec[37:39] = pair
    rec[11:15] = (1000).to_bytes(4, "little")  # the plotted rows end at 1000: a whole column
    rec[76] = plot
    rec[380:510] = bytes((i * 7) % 251 + 1 for i in range(130))
    return pack_record(bytes(rec))[0]
