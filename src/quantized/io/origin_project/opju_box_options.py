"""A layer's box chart options: the ``_BCO2`` object, an LZ4 block of fixed layout (F-600 to F-609).

Every graph layer of a ``.opju`` holds an object named ``_BCO2`` (Origin's box chart options).
Behind its name stand a few bytes of the sparse stream, then two varints, the UNPACKED and the
PACKED size, then an LZ4 block (``opju_blocks.lz4_block``). Unpacked it is 546 bytes (3,400 blocks
of the public corpus) or 560 (30), and every setting sits at ONE fixed place. The places were found
by Origin-built specimens with one setting changed (COM read-back of the layer's ``Histogram``
node, saved, unpacked, compared) and judged against the COM read-back of every box plot.

======  ==========================================================================
byte    meaning (Origin's tree node)
======  ==========================================================================
2       the MEAN symbol's kind, Origin's symbol-kind number (7 an x, 3 an up triangle, 18 a
        five-point star: ``curve_style_color.symbol_shape``). ``Percentile/ShapeMean`` is another
        numbering of the same choice (2 is 2, 3 is 3, 9 is 18, 13 is 7): 55 corpus layers read
        back, every kind one tree value
7       ``Percentile/InteriorMean`` (0 solid, which a specimen draws filled, 1, 3: 43 and 3 layers;
        the other two are not told apart)
13      ``Histogram/BoxChart/WhiskerRange`` (``BOXCHARTWHISKERTYPE``: 0 none, 1 to 3
        percentile pairs, 4 SD, 5 SE, 6 coefficient x IQR, 7 min to max)
14      ``BoxRange`` (``BOXCHARTBOXTYPE``: 0 SE, 1 SD, 2 25 to 75, 3 10 / 25 / 75 /
        90, 4 constant)
48..55  ``WhiskerCoeff`` (little-endian float64: 1.5, 1, 3)
64      bit 0x40 ``Outliers``; bits 0x24 with bytes 65 and 67 the ``BoxType``
330     ``BoxStyle`` (0 none, 1 box, 2 I-shaped, 3 diamond, 4 notched)
344..351 ``BoxChart/DataWidth`` (little-endian float64, percent of the box width the raw points
        spread over: 0, 40, 60; Origin's "not set" -1.23456789e-300 reads as ``None``). One place
        for all 92 box layers of the owner corpus, equal to the COM read-back (F-1305)
0, 1, 3, 4  the 1 %, 99 %, maximum and minimum symbol's kind (same numbering as byte 2; the tree's
        13 is 7 and 15 is 9, a horizontal bar: specimens set each to 3 and read it back at its own
        byte); 5, 6, 8, 9 their ``Interior*`` (specimens set each to 0; byte 7 is the mean's)
352     ``Percentile/Enable*``: min 0x01, 1 % 0x02, mean 0x04, 99 % 0x08, max 0x10,
        median 0x40
108     ``Percentile/Size``, u16 = points x 500 (specimens: 5 -> 2500, 12 -> 6000)
272/276 ``Percentile/EdgeColor`` / ``FillColor``, int32 (Origin colour index, -9 auto)
======  ==========================================================================

Box type (``OKBC``): 0 box, 1 dots, 2 box over dots, 3 / 4 dots beside the box, 5 bar. Bytes
``(64 & 0x24, 65 & 0x18, 67 & 0x02)``: ``(0, 0, 0)`` 0; ``(0, 8, 0)`` 1; ``(4, 0, 0)`` 2;
``(0x24, 0, 0)`` 3; ``(0x24, 0x10, 0)`` 4; ``(4, 8, 2)`` 5; any other combination reads nothing
(bit 0x20 of byte 65 is another setting: it is set on every violin layer of ``soil deep``).

**Symbols of a dots or bar layer.** Such a layer (types 1 and 5) stores the enable bits it had, but
Origin reads every symbol OFF (COM, the 16 plots of the 6 such corpus layers, all of them), so the
reader reports none.

**Which layer.** The blocks stand in the page in the order of its layers, one per layer (all 77
box pages of the corpus; ``opju_stat_box_settings`` also requires the block count to equal the
page's length-prefixed layer anchors, so a block hidden in a larger one reads nothing).

**Fail closed.** A block that does not unpack to exactly its declared size, a length other than 546
(the 560-byte form has no COM oracle for its places), or a value outside the enums above reads
nothing.

Pure library: bytes in, values out.
"""

from __future__ import annotations

import re
import struct
from typing import Any

from quantized.io.origin_project.opju_blocks import lz4_block

__all__ = ["BLOCK_SIZES", "MEAN_LOOK_KEYS", "bco2_blocks", "box_options"]

#: The keys of ``box_options`` that describe the mean symbol (not part of a figure's ``stat_box``).
MEAN_LOOK_KEYS = ("mean_shape", "mean_interior", "mean_edge", "mean_fill")

#: Unpacked sizes whose places are proven (546). 560 is a newer build whose places are checked by
#: ``tests`` against the COM read-back before it is added here.
BLOCK_SIZES = (546,)
_NAME = b"_BCO2"
_SEARCH = 60
_WHISKERS = frozenset({0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11})
_BOX_TYPES = {
    (0x00, 0x00, 0x00): 0,
    (0x00, 0x08, 0x00): 1,
    (0x04, 0x00, 0x00): 2,
    (0x24, 0x00, 0x00): 3,
    (0x24, 0x10, 0x00): 4,
    (0x04, 0x08, 0x02): 5,
}
_ENABLE_BITS = 0x5F
_NO_SYMBOLS = frozenset({1, 5})


def _unset(v: float) -> bool:
    """Origin's "not set" double, -1.23456789e-300."""
    return -1e-200 < v < 0


def _varint(b: bytes, p: int) -> tuple[int | None, int]:
    v = s = 0
    while p < len(b) and s < 35:
        c = b[p]
        p += 1
        v |= (c & 0x7F) << s
        s += 7
        if not c & 0x80:
            return v, p
    return None, p


def _unpack_after(b: bytes, start: int) -> bytes | None:
    """The block whose two varints (unpacked, packed size) stand within 60 bytes after ``start``."""
    for p in range(start, min(start + _SEARCH, len(b) - 8)):
        n, q = _varint(b, p)
        c, r = _varint(b, q) if n is not None else (None, q)
        if n is None or c is None or not 300 <= n <= 2000 or not 60 <= c < n or r + c > len(b):
            continue
        unpacked = lz4_block(b[r : r + c], n)
        if unpacked is not None:
            return unpacked
    return None


def bco2_blocks(region: bytes) -> list[bytes | None]:
    """The unpacked ``_BCO2`` block of every occurrence in ``region``, in file order (``None`` where
    one does not unpack: it lies inside a larger block)."""
    return [_unpack_after(region, m.end()) for m in re.finditer(re.escape(_NAME), region)]


def box_options(block: bytes | None) -> dict[str, Any] | None:
    """The settings of one unpacked block: ``whisker``, ``box_range``, ``whisker_coeff``,
    ``outliers``, ``box_type``, ``box_style``, ``mean`` and the other symbols' ``enable`` bits.
    ``None`` for a block of another size or with a value outside the enums."""
    if block is None or len(block) not in BLOCK_SIZES:
        return None
    whisker, box_range, flags = block[13], block[14], block[64]
    kind = _BOX_TYPES.get((flags & 0x24, block[65] & 0x18, block[67] & 0x02))
    (coeff,) = struct.unpack_from("<d", block, 48)
    style, enable = block[330], block[352]
    (spread,) = struct.unpack_from("<d", block, 344)
    if (
        whisker not in _WHISKERS
        or box_range > 5
        or kind is None
        or style > 4
        or enable & ~_ENABLE_BITS
        or not 0 < coeff < 100
        or not (_unset(spread) or 0 <= spread <= 100)  # Origin's sentinel, or a percent
    ):
        return None
    # a dots-only (1) or bar (5) layer stores the bits it had but Origin reads every symbol back OFF
    # (COM: the 16 plots of the 6 such layers of the corpus, all of them): no box, no box symbols
    if kind in _NO_SYMBOLS:
        enable = 0
    return {
        "whisker": whisker,
        "box_range": box_range,
        "whisker_coeff": coeff,
        "outliers": bool(flags & 0x40),
        "box_type": kind,
        "box_style": style,
        "data_width": None if _unset(spread) else spread,
        "mean": bool(enable & 0x04),
        "enable": enable,
        "mean_shape": block[2],
        "mean_interior": block[7],
        "mean_edge": struct.unpack_from("<i", block, 272)[0],
        "mean_fill": struct.unpack_from("<i", block, 276)[0],
        "pct_shape": {"1": block[0], "99": block[1], "max": block[3], "min": block[4]},
        "pct_interior": {"1": block[5], "99": block[6], "max": block[8], "min": block[9]},
    }
