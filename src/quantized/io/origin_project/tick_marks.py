"""Which way an axis' tick MARKS point, and whether it has any (``layer.x|y.ticks``, F-1067).

The axis record that follows an axis' first side record (record 3 for X, 9 for Y of the twelve
plain axis records, :mod:`opju_tick_labels`) holds the tick style in the high nibble of byte 37:
Origin's own ``layer.<axis>.ticks`` bit field, bit 1 = major ticks IN, 2 = major ticks OUT, 4 =
minor ticks IN, 8 = minor ticks OUT (both out, 10, is the default of an ``.opj``; major out only,
2, the usual one of an ``.opju``).

Origin 2026b COM read-back of ``layer.x.ticks`` / ``layer.y.ticks``: byte 37 >> 4 equals it on
all 898 axes of the 449 figure layers of the corpus ``.opj`` and on all 6,548 axes of the 3,274
figure layers of the corpus ``.opju`` whose twelve records the reader found (values 0, 1, 2, 4, 5,
8, 9, 10, 12, 15; 0 contradicted; the 85 axes whose record guard fails stay unclaimed).
Only those ten styles are read. The low nibble is not read: it is 0 in the ``.opj`` and 1 or 2 on
20 ``.opju`` axes whose read-back still equals the high nibble.

What is said is only what differs from a plain outward axis: ``{"tick_marks": {"x": {"major":
"in", "minor": "in"}}}`` with ``major`` / ``minor`` ``"in"``, ``"out"``, ``"both"`` or ``"none"``.
Major out with no minor or outward minor ticks is the app's own look, so it says nothing. The
opposite side (top / right) has its own record (5 / 11) and the minor COUNT its own byte of the
layer record: both are read by :mod:`tick_extras` (F-1110, F-1111).

Pure library: records in, a dict out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_stat_labels import _SIDE_ID

__all__ = ["TICK_STYLES", "tick_marks_of_records"]

_RECORDS = 12
_STYLE_BYTE = 37
_AXIS_RECORD = {"x": 3, "y": 9}  # the axis record after the bottom / left side record
_SIDE_RECORDS = (2, 4, 8, 10)
_MAJOR = {0: "none", 1: "in", 2: "out", 3: "both"}  # bits 1 and 2
_MINOR = {0: "none", 1: "in", 2: "out", 3: "both"}  # bits 4 and 8, shifted down
# ticks bit fields the read-back proves (both containers); the others are not claimed
TICK_STYLES: dict[int, tuple[str, str]] = {
    n: (_MAJOR[n & 3], _MINOR[n >> 2]) for n in (0, 1, 2, 4, 5, 8, 9, 10, 12, 15)
}
_PLAIN = frozenset({"out"})  # a major that is out, with a minor that is none or out: no claim


def tick_marks_of_records(recs: list[bytes]) -> dict[str, dict[str, dict[str, str]]]:
    """``{"tick_marks": {axis: {"major": dir, "minor": dir}}}`` for the axes whose tick style is
    a proven one other than a plain outward axis, or ``{}`` (also for any layer that is not the
    twelve plain axis records with the ``f7 ff`` side records)."""
    if len(recs) != _RECORDS or any(recs[i][15:17] != _SIDE_ID for i in _SIDE_RECORDS):
        return {}
    marks: dict[str, dict[str, str]] = {}
    for axis, idx in _AXIS_RECORD.items():
        style = recs[idx][_STYLE_BYTE] >> 4
        if style not in TICK_STYLES:
            continue
        major, minor = TICK_STYLES[style]
        if major in _PLAIN and minor in ("none", "out"):
            continue
        marks[axis] = {"major": major, "minor": minor}
    return {"tick_marks": marks} if marks else {}
