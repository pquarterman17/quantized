"""The sparse stream of a curve token, walked into its record (``curve_style_color``'s grammar).

Two readings, the second only for a stream the first cannot finish:

1. **The grammar** of ``curve_style_color``: a tag ``0x80..0xBF`` skips ``tag - 0x80 + 3`` zero
   bytes and writes ``len`` literals; ``0xC0..0xC3`` repeats a byte; ``0x01..0x7F`` is a bare
   literal run. The record is complete at offset 519, or at 515 for an older build
   (``opju_short_record``).
2. **A skip tag followed by an RLE code** (F-521): a tag whose next byte is ``0xC0..0xC3`` is a
   plain skip, and the RLE code is the next chunk (``85 c0 66`` = 8 zeros, then three ``66``). The
   first reading takes that byte as a literal length of 192 to 195 and loses the stream. Used
   only when the first reading fails (11 of 12,600 public records, 6 projects, among them every
   column plot of ``mobilebandwidth`` Figure_19), never where it succeeds: 602 records finish
   under both readings with different bytes, and the first is the proven one there. A record read
   this way is a ``ShortRecord`` (colour and scatter symbol withheld), judged against the COM
   read-back in ``tests/test_io_origin_opju_short_record.py``'s corpus anchor.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_short_record import ShortRecord, short_record_ends

__all__ = ["walk_record"]


def _walk(b: bytes, tag_pos: int, length: int, rle_skip: bool) -> tuple[bytes | None, bool]:
    """``(record or None, the stream was complete at 515)``."""
    buf = bytearray(length)
    pos, p, n = 1, tag_pos, len(b)
    while p < n and pos < length:
        t = b[p]
        if 0x80 <= t <= 0xBF:  # tagged chunk: skip zeros, then literal bytes
            if p + 2 > n:
                return None, False
            ln = b[p + 1]
            if rle_skip and 0xC0 <= ln <= 0xC3:
                pos += (t - 0x80) + 3  # a plain skip: the next byte is an RLE code
                p += 1
                continue
            if p + 2 + ln > n:
                return None, False
            pos += (t - 0x80) + 3
            payload = b[p + 2 : p + 2 + ln]
            end = min(pos + ln, length)
            if pos < length:
                buf[pos:end] = payload[: end - pos]
            pos += ln
            p += 2 + ln
        elif 0xC0 <= t <= 0xC3:  # RLE run: (t-0xc0)+3 copies of the next byte
            if p + 2 > n:
                return None, False
            run = (t - 0xC0) + 3
            end = min(pos + run, length)
            if pos < length:
                buf[pos:end] = bytes([b[p + 1]]) * (end - pos)
            pos += run
            p += 2
        elif 0 < t < 0x80:  # bare literal continuation
            if p + 1 + t > n:
                return None, False
            end = min(pos + t, length)
            if pos < length:
                buf[pos:end] = b[p + 1 : p + 1 + (end - pos)]
            pos += t
            p += 1 + t
        else:  # 0x00 / unknown escape: the stream ended before the record did
            return (bytes(buf), True) if short_record_ends(b, p, pos) else (None, False)
    return (bytes(buf) if pos >= length else None), False


def walk_record(b: bytes, tag_pos: int, length: int) -> bytes | None:
    """The ``length``-byte (519) record of the token whose id chunk starts at ``tag_pos``, a
    ``ShortRecord`` for a 515-byte one or one read by the skip-then-RLE variant, else ``None``."""
    rec, short = _walk(b, tag_pos, length, False)
    if rec is not None:
        return ShortRecord(rec) if short else rec
    alt, short = _walk(b, tag_pos, length, True)
    return ShortRecord(alt) if alt is not None else None
