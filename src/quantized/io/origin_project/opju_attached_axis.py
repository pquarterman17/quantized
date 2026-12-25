"""Whether an ``.opju`` curve is attached to its layer's SECOND Y axis (F-1600).

The flag sits in the format object that follows the curve's record; what the second scale is and
how such a layer is drawn are ``opju_second_axis``. Apart from that module because the curve
reader calls this one. Pure library: bytes in, plain values out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_style_record import packed_extent

__all__ = ["attached_fields"]

# a curve record's format object: its raw start, the tag in it that precedes a string (a label
# format or a comment), and where the flag byte sits after that tag for a string of length 0.
# The tag itself moves too (byte 148 in most objects, 156 in some), so it is searched for.
_SIG = bytes.fromhex("01588009980340b3")
_STR_TAG, _TAG_FROM, _TAG_TO = bytes.fromhex("51111111"), 140, 200
_STR_LEN_OFF, _FLAG_OFF, _FLAG_BIT = 8, 230, 0x10  # both from the tag
_SEPARATORS = (0x00, 0x0A)
_MAX_GAP, _MAX_OBJECT = 4096, 20_000


def attached_fields(b: bytes, tag_pos: int) -> dict[str, bool]:
    """``{"secondY": True}`` when the curve whose record starts at ``tag_pos`` is attached to the
    layer's second Y axis, else ``{}`` (also when no format object follows the record).

    The object is the next one after the record that starts with ``_SIG``: most follow at once,
    the first plot of a group has other property blocks in between."""
    extent = packed_extent(b, tag_pos)
    if extent is None:
        return {}
    end = extent[0] + extent[1]
    at = b.find(_SIG, end, end + _MAX_GAP)
    if at < end + 2:
        return {}
    if b[at - 2] & 0x80:  # a two-byte length, low bits first
        clen, lead = (b[at - 2] & 0x7F) | (b[at - 1] << 7), at - 3
    else:
        clen, lead = b[at - 1], at - 2
    if lead < end or b[lead] not in _SEPARATORS:
        return {}
    obj = rle_expand(b, at, clen, _MAX_OBJECT)
    tag = -1 if obj is None else obj.find(_STR_TAG, _TAG_FROM, _TAG_TO)
    if obj is None or tag < 0:
        return {}
    length = obj[tag + _STR_LEN_OFF : tag + _STR_LEN_OFF + 4]
    flag = tag + _FLAG_OFF + int.from_bytes(length, "little")
    if flag >= len(obj) or not obj[flag] & _FLAG_BIT:
        return {}
    return {"secondY": True}
