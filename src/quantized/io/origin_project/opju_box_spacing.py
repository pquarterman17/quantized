"""A box plot's BoxWidth, Gap and Overlap: fixed places of its curve record (F-1500 to F-1505).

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

``BoxWidthParameterType`` is byte 329 of the layer's ``_BCO2`` block (specimens 0 / 1 / 2 / 5 / 10
each move that byte only; Graph7 of the Degree project reads 10; 656 of 670 corpus plots equal to
COM, 14 on pages whose layer anchors do not match their blocks are not read, 0 wrong; values seen
0 and 10).

**The drawn box (F-1501, F-1503).** Type 0 and one box per category (``SubgroupColLabel`` 0, byte
122 of the plot's 625-byte chunk): BoxWidth x (1 - Gap/100) of the category pitch, Overlap moves
nothing. With ``SubgroupColLabel`` 3 the box also shrinks by (1 - Overlap/100) (specimens, Overlap
0 / 20 / 40: 296 / 238 / 180 px; Origin's own Graph124 export 443 / 355 / 267). A nonzero type
scales each box by its own n (Graph7: 508 / 352 / 271 / 260 px at Gap 0). A 273-byte chunk with
``SubgroupColLabel`` 0 may carry a ``SubgroupSize`` (2, 3: three corpus layers) that is invisible in
the chunk. Those read nothing and the app keeps its fixed width.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import TypedDict

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

__all__ = ["BoxSpacing", "box_fraction", "box_spacing", "spacing_of_record", "width_type"]

BOX_PLOT_TYPE = 206
_PLOT_TYPE_AT, _WIDTH_AT, _OVERLAP_AT, _GAP_AT = 76, 20, 278, 282
_TYPE_AT, _BLOCK_SIZE, _COL_LABEL_AT = 329, 546, 122
_CHUNKS = (273, 625)  # the two sizes whose byte 122 is SubgroupColLabel (judged, opju_stat_labels)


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


def width_type(block: bytes | None) -> int | None:
    """``BoxWidthParameterType`` of a layer's unpacked ``_BCO2`` block (546 bytes), or ``None``."""
    return block[_TYPE_AT] if block is not None and len(block) == _BLOCK_SIZE else None


def box_fraction(page: bytes, chunks: list[bytes], block: bytes | None) -> float | None:
    """The drawn box as a share of the category pitch for a single-layer page, or ``None`` where it
    is not proven (module docstring): every plot must have a 625-byte chunk with the same
    ``SubgroupColLabel`` (0 or 3), the type must be 0 and the first box record must read."""
    if not chunks or any(len(c) not in _CHUNKS for c in chunks):
        return None
    col = chunks[0][_COL_LABEL_AT]
    if col not in (0, 3) or any(c[_COL_LABEL_AT] != col for c in chunks):
        return None
    if col == 0 and any(len(c) != 625 for c in chunks):
        return None  # the 273-byte pages with a SubgroupSize (2, 3) look like size 0: unproven
    if width_type(block) != 0:
        return None
    records = box_spacing(page)
    first = records[0] if len(records) == len(chunks) else None
    if first is None:
        return None
    frac = first["box_width"] / 100 * (1 - first["gap"] / 100)
    if col == 3:
        frac *= 1 - first["overlap"] / 100
    return round(frac, 6) if frac >= 0.05 else None
