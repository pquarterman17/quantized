"""The run-packed ("sparse") grammar of a ``.opju`` layer record: bytes in, the record out.

Token by token (``opju_layer_record`` has the evidence): ``0x01..0x7f`` = that many literal bytes;
``0x80..0xbf`` = ``t - 0x80 + 3`` zero bytes; ``0xc0..0xff`` + one byte = that byte repeated
``t - 0xc0 + 3`` times; ``0x00`` is no token here (fail closed). A module of its own because the
frame reader (``figure_geometry``) sits below the layer record reader.
"""

from __future__ import annotations

__all__ = ["expand_sparse"]


def expand_sparse(b: bytes, off: int, length: int) -> bytes | None:
    """The first ``length`` bytes of the sparse record starting at ``off``,
    or ``None`` when the stream ends or meets a ``00`` token first."""
    out = bytearray()
    p, n = off, len(b)
    while len(out) < length:
        if p >= n:
            return None
        t = b[p]
        if t == 0:
            return None
        if t < 0x80:
            if p + 1 + t > n:
                return None
            out += b[p + 1 : p + 1 + t]
            p += 1 + t
        elif t < 0xC0:
            out += bytes(t - 0x80 + 3)
            p += 1
        else:
            if p + 2 > n:
                return None
            out += bytes([b[p + 1]]) * (t - 0xC0 + 3)
            p += 2
    return bytes(out[:length])
