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
the chunk: it is byte 503 of the layer's FIRST box curve record (F-1510; specimens size 2 / 3 / 5
each move that byte only, 55 corpus layers equal to COM, 0 wrong). A sized subgroup (2, 3, 5) is
drawn like ``SubgroupColLabel`` 3, BoxWidth x (1 - Gap) x (1 - Overlap) of the slot (specimens at
Overlap 0 / 20 / 50, Gap 5 / 20, BoxWidth 50 / 80 / 100; Origin's export of ``Graph82`` 219 px for
218.5 predicted); a size that is not 0, 2, 3 or 5 reads nothing.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import struct
from typing import TypedDict

from quantized.io.origin_project.opju_curve_token import CURVE_TOKEN
from quantized.io.origin_project.opju_style_record import opju_style_record

__all__ = [
    "BoxSpacing",
    "box_fraction",
    "box_spacing",
    "size_of_record",
    "spacing_of_record",
    "subgroup_size",
    "width_type",
]

BOX_PLOT_TYPE = 206
_PLOT_TYPE_AT, _WIDTH_AT, _OVERLAP_AT, _GAP_AT = 76, 20, 278, 282
_TYPE_AT, _BLOCK_SIZE, _COL_LABEL_AT = 329, 546, 122
_SIZE_AT, _SIZES = 503, (2, 3, 5)  # SubgroupSize place, and the sizes a specimen proved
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


def size_of_record(rec: bytes) -> int | None:
    """``SubgroupSize`` of one 519-byte box curve record: 0 or a proven 2 / 3 / 5, else ``None``."""
    if len(rec) < _SIZE_AT + 1 or rec[_PLOT_TYPE_AT] != BOX_PLOT_TYPE:
        return None
    size = rec[_SIZE_AT]
    return size if size == 0 or size in _SIZES else None


def subgroup_size(page: bytes) -> int | None:
    """The size of the page's FIRST box curve record (F-1510), ``None`` without one."""
    for m in CURVE_TOKEN.finditer(page):
        rec = opju_style_record(page, m.start() + 3)
        if rec is not None and rec[_PLOT_TYPE_AT] == BOX_PLOT_TYPE:
            return size_of_record(rec)
    return None


def box_fraction(page: bytes, chunks: list[bytes], block: bytes | None) -> float | None:
    """The drawn box as a share of the slot (category pitch / boxes of a cluster) for a single-layer
    page, or ``None`` where it is not proven (module docstring): every plot must have a 273 or
    625-byte chunk with the same ``SubgroupColLabel`` (0 or 3), the type must be 0, the first box
    record must read, and a sized subgroup (``SubgroupSize`` 2 / 3 / 5) needs column label 0."""
    if not chunks or any(len(c) not in _CHUNKS for c in chunks):
        return None
    col = chunks[0][_COL_LABEL_AT]
    if col not in (0, 3) or any(c[_COL_LABEL_AT] != col for c in chunks):
        return None
    if width_type(block) != 0 or (size := subgroup_size(page)) is None or (size and col != 0):
        return None
    records = box_spacing(page)
    first = records[0] if len(records) == len(chunks) else None
    if first is None:
        return None
    frac = first["box_width"] / 100 * (1 - first["gap"] / 100)
    if col == 3 or size:
        frac *= 1 - first["overlap"] / 100
    return round(frac, 6) if frac >= 0.05 else None
