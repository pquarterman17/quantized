"""The plot-type byte of a ``.opju`` curve record whose tail cannot be walked (F-248).

``opju_style_record.opju_style_record`` returns a curve's 519-byte anchor record only when
its packed object expands to exactly 519 (or 515) bytes, so that an unreached zero region is never
misread as palette black. Origin 2026b writes some records of another length: on a ridgeline
page whose format tree was applied (``ridgeline/default_applied`` and four more specimens), the
FIRST plot's tail holds inline GUID text whose length differs from the plain page's, so the plot
was dropped with no note and the ridgeline imported with B missing.

The plot type (offset 76) and the X id are written long before that point. The packed object is
expanded by the packing's own reader (``opju_blocks.rle_expand``, F-580), whatever its length,
and the record's front is used. The prefix record is used for the plot-type read only
(``rowless_kind``); no colour or style field is ever read from it.

Pure library: bytes in, bytes out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_blocks import rle_expand
from quantized.io.origin_project.opju_style_record import packed_extent

__all__ = ["plot_type_prefix"]

_RECORD_LEN = 519
_PLOT_TYPE_OFF = 76
_LIMIT = 4000  # a record's expansion: never a page


def plot_type_prefix(b: bytes, tag_pos: int) -> bytes | None:
    """The front of the record whose packed object frames ``tag_pos``, as a 519-byte buffer, or
    ``None`` unless the object expands exactly and reaches past the plot-type byte."""
    extent = packed_extent(b, tag_pos)
    if extent is None:
        return None
    rec = rle_expand(b, extent[0], extent[1], _LIMIT)
    if rec is None or len(rec) <= _PLOT_TYPE_OFF:
        return None
    return (rec + bytes(_RECORD_LEN))[:_RECORD_LEN]
