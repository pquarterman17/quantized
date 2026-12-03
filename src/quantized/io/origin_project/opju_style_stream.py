"""Reconstruct a ``.opj`` curve-anchor record from the ``.opju`` sparse token that stores it.

The grammar and the record's fields are in ``curve_style_color``'s docstring; this module is the
stream walk alone (split out of it to keep that module under the size ceiling). Two lengths exist:
the 519-byte record and the 515-byte one the older build writes (ledger F-540; ``opju_label_place``
knows both for the column property blocks). Every field read from either sits before offset 492,
where the two agree.
"""

from __future__ import annotations

__all__ = ["opju_style_record"]

_RECORD_LEN = 519  # the .opj curve-anchor record length (515 variant differs past 492)
_SHORT_RECORD_LEN = 515  # the older build's record (fields before offset 492 agree)
_BODY_TAIL = bytes((0x01, 0x58, 0x80, 0x09))  # after the record's u16: 01, then the DataPlot body


def _short_record_ends(b: bytes, p: int, pos: int) -> bool:
    """The 515-byte record of the older build (``opju_label_place._SIZES``; ledger F-540): the walk
    ends exactly at offset 515 and the bytes after it are the same ``<u16> 01`` tail and the
    ``58 80 09`` DataPlot body that follow a 519-byte record. The fields read here all sit before
    offset 492, where the two lengths agree; the last four bytes stay zero."""
    return pos == _SHORT_RECORD_LEN and b[p + 2 : p + 6] == _BODY_TAIL


def opju_style_record(b: bytes, tag_pos: int) -> bytes | None:
    """Reconstruct the 519-byte curve-anchor record from the CPYUA sparse
    stream whose id chunk (``80 01/03 <id>``) starts at ``tag_pos``.

    Follows the chunk grammar in the module docstring. Returns ``None``
    unless the stream demonstrably completes the record (reaches offset
    519 exactly, as every validated real stream does) -- a partial
    reconstruction could misread an unreached zero region as palette black,
    which is exactly the wrong-color failure this gate forbids."""
    buf = bytearray(_RECORD_LEN)
    pos = 1  # the id chunk's skip starts after the record's offset-0 byte
    p = tag_pos
    n = len(b)
    while p < n and pos < _RECORD_LEN:
        t = b[p]
        if 0x80 <= t <= 0xBF:  # tagged chunk: skip zeros, then literal bytes
            if p + 2 > n:
                return None
            ln = b[p + 1]
            if p + 2 + ln > n:
                return None
            pos += (t - 0x80) + 3
            payload = b[p + 2 : p + 2 + ln]
            end = min(pos + ln, _RECORD_LEN)
            if pos < _RECORD_LEN:
                buf[pos:end] = payload[: end - pos]
            pos += ln
            p += 2 + ln
        elif 0xC0 <= t <= 0xC3:  # RLE run: (t-0xc0)+3 copies of the next byte
            if p + 2 > n:
                return None
            run = (t - 0xC0) + 3
            end = min(pos + run, _RECORD_LEN)
            if pos < _RECORD_LEN:
                buf[pos:end] = bytes([b[p + 1]]) * (end - pos)
            pos += run
            p += 2
        elif 0 < t < 0x80:  # bare literal continuation
            if p + 1 + t > n:
                return None
            end = min(pos + t, _RECORD_LEN)
            if pos < _RECORD_LEN:
                buf[pos:end] = b[p + 1 : p + 1 + (end - pos)]
            pos += t
            p += 1 + t
        else:  # 0x00 / unknown escape: the stream ended before the record did
            return bytes(buf) if _short_record_ends(b, p, pos) else None
    return bytes(buf) if pos >= _RECORD_LEN else None
