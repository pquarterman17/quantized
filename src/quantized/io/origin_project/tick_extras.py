"""Opposite-side tick marks and minor tick counts of a layer (``layer.x2|y2.ticks``,
``layer.x|y.minorTicks``, F-1110 / F-1111).

**Opposite side.** The twelve plain axis records of :mod:`opju_tick_labels` hold, per axis, a side
record, the first axis record (3 for X, 9 for Y: the bottom / left side) and, after the second
side record, a second axis record (5 for X, 11 for Y: the top / right side). Byte 37 >> 4 of that
second record is Origin's ``layer.x2.ticks`` / ``layer.y2.ticks`` (the same bit field as
:mod:`tick_marks`: 1 major in, 2 major out, 4 minor in, 8 minor out); bit ``0x80`` of its byte 38
is the side's "show axis and ticks" flag (``layer.x.showAxes`` bit 2; ``0x40`` in an ``.opj``,
``0x80`` in an ``.opju`` Origin 2026b saved, as the label flags of F-883).

What is said: the shown side's axis line, and its ticks only when they are the very look the
bottom / left axis has (the app gives the opposite side the primary axis' tick look: one
direction per axis, on screen and in matplotlib alike) or none at all.

**Minor count.** Byte 55 (X) / 98 (Y) of the layer record (the byte pair F-807 read as a scale
type: its first byte is Origin's ``layer.x|y.minorTicks``, 8 on a log axis by default) with byte
56 / 99 the scale code, 0 for a linear axis.

Pure library: records / bytes in, a dict out.
"""

from __future__ import annotations

from quantized.io.origin_project.opju_stat_labels import _SIDE_ID
from quantized.io.origin_project.tick_marks import TICK_STYLES

__all__ = ["tick_extras_of_records"]

_RECORDS = 12
_SIDE_RECORDS = (2, 4, 8, 10)
_FIRST = {"x": 3, "y": 9}  # bottom / left axis record
_SECOND = {"x": 5, "y": 11}  # top / right axis record
_STYLE_BYTE = 37
_SHOWN_BYTE = 38
_OPPOSITE_SHOWN = 0xC0  # 0x40 or 0x80: the side is shown
_SCALE_OFFSET = {"x": 55, "y": 98}


def _minor_counts(layer: bytes | None, styles: dict[str, int]) -> dict[str, int]:
    """Minor ticks between majors of the LINEAR axes whose own style draws minor ticks."""
    out: dict[str, int] = {}
    if layer is None:
        return out
    for axis, off in _SCALE_OFFSET.items():
        if len(layer) <= off + 1 or layer[off + 1] != 0:
            continue  # not a linear axis (code 0): the app draws log minors itself
        style = styles.get(axis)
        if style is not None and style & 0b1100 and layer[off] > 0:
            out[axis] = layer[off]
    return out


def tick_extras_of_records(recs: list[bytes], layer: bytes | None = None) -> dict[str, object]:
    """``{"tick_sides": {axis: {"ticks": bool}}, "minor_ticks": {axis: n}}`` (each key
    only when it has something to say), or ``{}`` for a layer that is not the twelve plain axis
    records with the ``f7 ff`` side records."""
    if len(recs) != _RECORDS or any(recs[i][15:17] != _SIDE_ID for i in _SIDE_RECORDS):
        return {}
    styles: dict[str, int] = {}
    sides: dict[str, dict[str, bool]] = {}
    for axis in ("x", "y"):
        first = recs[_FIRST[axis]][_STYLE_BYTE] >> 4
        if first in TICK_STYLES:
            styles[axis] = first
        second = recs[_SECOND[axis]]
        if not second[_SHOWN_BYTE] & _OPPOSITE_SHOWN:
            continue
        style = second[_STYLE_BYTE] >> 4
        if style == 0:
            sides[axis] = {"ticks": False}  # a line with no ticks (a frame)
        elif style == first and style in TICK_STYLES:
            sides[axis] = {"ticks": True}
        else:
            sides[axis] = {}  # shown, with ticks of another look: the line only
    minors = _minor_counts(layer, styles)
    out: dict[str, object] = {}
    if sides:
        out["tick_sides"] = sides
    if minors:
        out["minor_ticks"] = minors
    return out
