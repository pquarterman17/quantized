"""A box plot's BoxWidth, Gap and Overlap: fixed places of its curve record (F-1500 to F-1503).

F-1490 booked Gap and Overlap as "not in the file" (the plot chunk only flips a flag). They are
in the 519-byte curve record (`opju_style_record`, plot type byte 76 = 206), found by the `box_gap`
specimens (Gap 0 / 13 / 20 / 37 / 60, Overlap 0 / 20 / 25 / 50, BoxWidth 50 / 75, one thing changed
each, saved by Origin, record expanded) and read back by Origin after a reload:

====  =====  ========================================================================
byte  width  meaning
====  =====  ========================================================================
20    u8     ``Groups/All/BoxChart/BoxWidth`` percent (also in the sparse record before the
             ``_HISTOGRAM`` head, ``opju_box_cap``: 670 of 670 plots here, 621 there)
278   i32    ``Spacing/Overlap`` x -500 (20 -> -10000, 0 -> 0, 25 -> -12500, 50 -> -25000)
282   u16    ``Spacing/Gap``: 50 x (100 - Gap) (Gap 0 -> 5000, 13 -> 4350, 60 -> 2000)
284   u16    ``Spacing/Thickness`` (never varied in the corpus: not read here)
====  =====  ========================================================================

A plot that is not the first of its group carries the plot template (width 40, gap 40, overlap 0),
not the group's value: Origin reads a group's settings from its FIRST plot, so callers take the
first box record of the layer. Judged against COM for the 670 box plots of the owner corpus: 0 wrong
(``tools/plot_corpus/box_spacing_judge.py``).

NOT drawn (F-1502): Origin draws BoxWidth x (1 - Gap/100) of the category pitch ONLY where
``BoxWidthParameterType`` is 0; a nonzero type (Graph7 of the Degree project: 10) scales each box by
its own n and the file place of that type is not found in the corpus form (in the specimens it is a
sparse field outside the record), so the app keeps its fixed width. Overlap moves nothing when each
category holds one box (specimens); its effect on a dodged cluster is not measured.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import TypedDict

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

__all__ = ["BoxSpacing", "box_spacing", "spacing_of_record"]

BOX_PLOT_TYPE = 206
_PLOT_TYPE_AT, _WIDTH_AT, _OVERLAP_AT, _GAP_AT = 76, 20, 278, 282


class BoxSpacing(TypedDict):
    box_width: int  # percent
    gap: int  # percent
    overlap: int  # percent


def spacing_of_record(rec: bytes) -> BoxSpacing | None:
    """The three values of one 519-byte curve record, ``None`` unless it is a box plot's and every
    value is a whole percent in range (fail closed)."""
    if len(rec) < 286 or rec[_PLOT_TYPE_AT] != BOX_PLOT_TYPE:
        return None
    width = rec[_WIDTH_AT]
    (overlap_raw,) = struct.unpack_from("<i", rec, _OVERLAP_AT)
    (gap_raw,) = struct.unpack_from("<H", rec, _GAP_AT)
    if not 1 <= width <= 100 or overlap_raw > 0 or overlap_raw % 500 or gap_raw % 50:
        return None
    overlap, gap = -overlap_raw // 500, 100 - gap_raw // 50
    if not (0 <= overlap <= 100 and 0 <= gap <= 100):
        return None
    return {"box_width": width, "gap": gap, "overlap": overlap}


def box_spacing(page: bytes) -> list[BoxSpacing | None]:
    """The spacing of every box plot record of the page bytes, in file order (``None`` for a record
    that does not read)."""
    out: list[BoxSpacing | None] = []
    for m in CURVE_TOKEN.finditer(page):
        rec = opju_style_record(page, m.start() + 3)
        if rec is not None and rec[_PLOT_TYPE_AT] == BOX_PLOT_TYPE:
            out.append(spacing_of_record(rec))
    return out
