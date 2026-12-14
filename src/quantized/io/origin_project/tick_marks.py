"""Which way an axis' tick MARKS point, and whether it has any (``layer.x|y.ticks``, F-1067).

The axis record that follows an axis' first side record (record 3 for X, 9 for Y of the twelve
plain axis records, :mod:`opju_tick_labels`) holds the tick style in the high nibble of byte 37:
the four bits are Origin's own ``layer.<axis>.ticks`` bit field, bit 1 = major ticks IN, 2 =
major ticks OUT, 4 = minor ticks IN, 8 = minor ticks OUT (the default is 2 + 8 = 10, both out).

Origin 2026b COM read-back of ``layer.x.ticks`` / ``layer.y.ticks`` over the 449 figure layers
of the corpus ``.opj`` whose axis records the reader found: byte 37 >> 4 equals the read-back on
all 898 axes (10 on 725, 5 on 137, 1 on 15, 0 on 21); the low nibble is 0 on all of them.

Only those four styles are read (the rest of the 16 are not seen, so not claimed), and only the
axes whose style is not the default (both out), as ``{"tick_marks": {"x": {"major": "in",
"minor": "in"}}}``. ``major`` / ``minor`` are ``"in"``, ``"out"``, ``"both"`` or ``"none"``. The
opposite side (top / right) has its own record (5 / 11) and is not read: the app draws no
opposite ticks of an imported figure.

Pure library: records in, a dict out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_stat_labels import _SIDE_ID

__all__ = ["TICK_STYLES", "tick_marks_of_records"]

_RECORDS = 12
_STYLE_BYTE = 37
_AXIS_RECORD = {"x": 3, "y": 9}  # the axis record after the bottom / left side record
_SIDE_RECORDS = (2, 4, 8, 10)
_DEFAULT = 10  # major out + minor out
# ticks bit field -> (major, minor): the styles the corpus read-back proves
TICK_STYLES: dict[int, tuple[str, str]] = {
    0: ("none", "none"),
    1: ("in", "none"),
    5: ("in", "in"),
    10: ("out", "out"),
}


def tick_marks_of_records(recs: list[bytes]) -> dict[str, dict[str, dict[str, str]]]:
    """``{"tick_marks": {axis: {"major": dir, "minor": dir}}}`` for the axes whose tick style is
    a proven one other than the default, or ``{}`` (also for any layer that is not the twelve
    plain axis records with the ``f7 ff`` side records)."""
    if len(recs) != _RECORDS or any(recs[i][15:17] != _SIDE_ID for i in _SIDE_RECORDS):
        return {}
    marks: dict[str, dict[str, str]] = {}
    for axis, idx in _AXIS_RECORD.items():
        byte = recs[idx][_STYLE_BYTE]
        style = byte >> 4
        if byte & 0x0F or style == _DEFAULT or style not in TICK_STYLES:
            continue
        major, minor = TICK_STYLES[style]
        marks[axis] = {"major": major, "minor": minor}
    return {"tick_marks": marks} if marks else {}
