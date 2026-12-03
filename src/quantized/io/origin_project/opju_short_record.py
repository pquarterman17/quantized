"""The 515-byte curve record an older Origin build writes into ``.opju`` (F-520).

``curve_style_color.opju_style_record`` rebuilds a curve token's record from its sparse stream
and demands that the stream reach offset 519, where a current build's record ends. A build of
2019 and before writes a record 4 bytes shorter: the stream ends at offset 515, with a 3-byte
trailer (one byte that varies per file, ``02`` or ``03``, ``01``) and then the DataPlot body
object (``58 80 09 98``) that follows every record. The same 515 / 519 split is in ``.opj``
(``opj_curves``: ``XRD.opj`` 515, ``Moke.opj`` 519), whose doc puts the difference past offset
492. Every style field read here (21, 23, 25, 76, 302-310, 362-365, 458) lies before 492, at the
same offset in both lengths. The trailer rule was compared with the looser one of the lane
``group-members`` (any first byte, then ``01 58 80 09``) over every curve token of the corpus: both
accept the same 789 streams that stop at 515 and nothing else, so the stricter one stays.

Without this the whole record was unread: 790 of the public corpus's 12,600 curve records, in
13 projects, lost their plot type, colour, width and symbol (a column plot drew as a line, a
group's colours fell back to the palette), and a column chart over a text X lost its plot type
altogether (``cropsinsilico`` Figure4, ``shawxgf`` 生化指标非线性: every column page).
"""

from __future__ import annotations

__all__ = ["SHORT_RECORD_LEN", "short_record_ends"]

SHORT_RECORD_LEN = 515
_BODY = b"\x58\x80\x09\x98"  # the DataPlot body object that follows a record


def short_record_ends(b: bytes, p: int, pos: int) -> bool:
    """``True`` when the stream, ending at ``b[p]`` after filling ``pos`` bytes of the record,
    is a complete 515-byte record: ``pos`` is exactly 515 and the 3-byte trailer and the body
    object follow. Anything else is an unreadable stream, as before."""
    return (
        pos == SHORT_RECORD_LEN
        and p + 7 <= len(b)
        and b[p + 1] in (2, 3)
        and b[p + 2] == 1
        and b[p + 3 : p + 7] == _BODY
    )
