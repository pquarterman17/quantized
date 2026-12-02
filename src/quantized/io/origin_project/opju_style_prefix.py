"""The plot-type byte of a ``.opju`` curve record whose tail cannot be walked (F-248).

``curve_style_color.opju_style_record`` returns a curve's 519-byte anchor record only when
its sparse stream completes the record, so that an unreached zero region is never misread as
palette black. Origin 2026b writes some records whose stream is NOT walkable to the end: on
a ridgeline page whose format tree was applied (``ridgeline/default_applied`` and four more
specimens), the FIRST plot's stream walks cleanly through offset 222 and then meets a
``00`` where a chunk tag belongs (the tail holds inline GUID text whose length differs from
the plain page's), so the plot was dropped with no note and the ridgeline imported with
B missing. The other two plots of the same page, and all three of the plain page, walk.

The plot type (offset 76) and the X id are written long before that point, and the chunk
grammar there is identical, so a walk that is clean up to the byte AFTER the plot type
reads it. The prefix record is used for the plot-type read only (``rowless_kind``); no
colour or style field is ever read from it.

Pure library: bytes in, bytes out.
"""

from __future__ import annotations

__all__ = ["plot_type_prefix"]

_RECORD_LEN = 519
_PLOT_TYPE_OFF = 76


def plot_type_prefix(b: bytes, tag_pos: int) -> bytes | None:
    """The record bytes written before the stream stops being walkable, as a 519-byte
    buffer, or ``None`` unless the walk was clean through the plot-type byte."""
    buf = bytearray(_RECORD_LEN)
    pos, p, n = 1, tag_pos, len(b)
    while p < n and pos <= _PLOT_TYPE_OFF:
        t = b[p]
        if 0x80 <= t <= 0xBF:
            if p + 2 > n or p + 2 + b[p + 1] > n:
                return None
            ln = b[p + 1]
            pos += (t - 0x80) + 3
            payload = b[p + 2 : p + 2 + ln]
            end = min(pos + ln, _RECORD_LEN)
            if pos < _RECORD_LEN:
                buf[pos:end] = payload[: end - pos]
            pos += ln
            p += 2 + ln
        elif 0xC0 <= t <= 0xC3:
            if p + 2 > n:
                return None
            run = (t - 0xC0) + 3
            end = min(pos + run, _RECORD_LEN)
            buf[pos:end] = bytes([b[p + 1]]) * (end - pos)
            pos += run
            p += 2
        elif 0 < t < 0x80:
            if p + 1 + t > n:
                return None
            end = min(pos + t, _RECORD_LEN)
            buf[pos:end] = b[p + 1 : p + 1 + (end - pos)]
            pos += t
            p += 1 + t
        else:
            return None
    return bytes(buf) if pos > _PLOT_TYPE_OFF else None
