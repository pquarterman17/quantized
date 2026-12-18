"""The data-label plot of a layer (plot type 232): label size, angle, offsets and colour (F-1511).

A Pareto's cumulative line carries its numbers as a SECOND plot of the layer, a ``DataLabels`` plot
(plot type byte 76 = 232). Its format is the layer tree's ``/DataLabels/All/{Size, Angle, XOffset,
YOffset, Color}`` (F-1472 searched the layer's ``_cart_object`` and the type-232 record and found
nothing: the fields sit in the record, where the template's values are not the group's). Found by
re-saving the Pareto ``Graph2A`` after changing one leaf at a time (Origin.Application, a copy; 9
saves, the packed objects expanded and the 519-byte records compared) and read back by Origin:

====  =====  =====================================================================
byte  width  meaning
====  =====  =====================================================================
19    i16    ``Angle`` x 10 (45 -> 450, 90 -> 900, -45 -> -450)
21    u8     ``Size`` (pt; 10 / 14 / 20 / 26 / 30 read back)
55    i8     ``XOffset`` / 5 (-100 -> -20, -60 -> -12, -300 -> -60, 200 -> 40, 0 -> 0)
56    i8     ``YOffset`` / 5 (70 -> 14, 40 -> 8, 120 -> 24, -50 -> -10)
362   u8     ``Color``, Origin's colour-list index (16, 2, 3, 8, 20 read back)
====  =====  =====================================================================

The two type-232 records of the owner corpus (mcm ``Graph2A`` and ``Graph1B``) read size 20,
angle 0, offsets -100 / 70 and colour 16, equal to Origin's own tree (COM). The offset is a whole
multiple of 5, so a record that is not one reads nothing (fail closed). What the offset MEANS on
the page (the label sits up and left of the point, scaling with ``Size``) is measured in the ledger
row and not drawn from here yet.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import TypedDict

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

__all__ = ["LabelPlot", "label_plot_of_record", "label_plots"]

LABEL_PLOT_TYPE = 232
_TYPE_AT, _ANGLE_AT, _SIZE_AT, _X_AT, _Y_AT, _COLOR_AT = 76, 19, 21, 55, 56, 362
_UNIT = 5  # one stored step of an offset


class LabelPlot(TypedDict):
    size: int  # points
    angle: float  # degrees
    x_offset: int  # Origin's own unit (the tree's XOffset)
    y_offset: int
    color: int  # Origin colour-list index


def label_plot_of_record(rec: bytes) -> LabelPlot | None:
    """The label format of one 519-byte type-232 record, ``None`` for any other record or one
    whose size is zero."""
    if len(rec) <= _COLOR_AT or rec[_TYPE_AT] != LABEL_PLOT_TYPE or rec[_SIZE_AT] == 0:
        return None
    (angle,) = struct.unpack_from("<h", rec, _ANGLE_AT)
    x, y = struct.unpack_from("<bb", rec, _X_AT)
    return {
        "size": rec[_SIZE_AT],
        "angle": angle / 10,
        "x_offset": x * _UNIT,
        "y_offset": y * _UNIT,
        "color": rec[_COLOR_AT],
    }


def label_plots(page: bytes) -> list[LabelPlot | None]:
    """Every type-232 record of the page bytes, in file order."""
    out: list[LabelPlot | None] = []
    for m in CURVE_TOKEN.finditer(page):
        rec = opju_style_record(page, m.start() + 3)
        if rec is not None and rec[_TYPE_AT] == LABEL_PLOT_TYPE:
            out.append(label_plot_of_record(rec))
    return out
