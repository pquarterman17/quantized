"""A box plot's EXTREME-outlier symbol (ledger F-1010 to F-1012).

Origin's box plot keeps TWO outlier symbols, ``Outliers/OutlierSub`` (values beyond the whisker
fence, F-925) and ``Outliers/Extreme`` (values beyond 3 x IQR from the box). Both live in the
62-byte record of the plot's type-``0x75`` chunk that ``opju_box_outliers`` reads: the Extreme
node repeats the outlier node's fields 13 bytes on, so, from the record start,

=====  ==========================================================================
byte   field
=====  ==========================================================================
15     ``Extreme/Shape`` (the numbering of the curve record, ``symbol_shape``)
16     ``Extreme/Fill``: 1 = the fill colour (automatic: open), 0 = solid in the edge colour
17     the build byte (3 in 2026b), as the outlier record's +4 bytes before
18     ``Extreme/Size`` u16, 1/500 pt, 0 = automatic (20 and 21 stay 0)
22     ``Extreme/EdgeColor`` u32 (``0xFFFFFFF7`` automatic = the border's colour)
26     ``Extreme/FillColor`` u32
30     ``Extreme/Transparency`` (the outlier node's is byte 14); 0x80 = 50 %
46     the text-symbol byte (``SymStyle`` 1 stores 0x21 and sets shape 0, fill 0): the outlier
       node's is byte 42
=====  ==========================================================================

and the flags u16 at chunk byte 44 holds one AUTO bit per node: ``0x04`` OutlierSub.AutoSymbol,
``0x08`` its AutoAlpha, ``0x10`` Extreme.AutoSymbol, ``0x20`` its AutoAlpha (``0x303C`` is all
four set; specimen ``ext_auto_off`` is ``0x302C``).

Meaning (specimens ``box_extreme/*`` and ``box_fence/*``, Origin 2026b pictures read back):

* The fence: the Extreme symbol is drawn on a value beyond ``Q1 - 3 x IQR`` or ``Q3 + 3 x IQR``,
  whatever the whisker coefficient (``box_fence``: coefficient 0.5, 1, 1.5 and 3 all put 20.5 on
  the outlier symbol and 21.5 on the extreme one, IQR 4, Q3 9; the low tail agrees, -8.5 / -9.5).
* AutoSymbol 0 on the Extreme node: its own shape, size, colours and ``Fill``, exactly as the
  outlier node's own symbol (``ext_shape_*``, ``ext_size_12``, ``ext_edge_red``, ``ext_fill_0``).
* AutoSymbol 1: the extreme value wears the OUTLIER node's symbol, own or automatic, and the
  node's own size and edge colour, where set, replace the outlier's (``ext_auto_size_12``,
  ``ext_auto_edge_red``, ``sub_own_ext_auto_size``, ``sub_own_ext_auto_edge``). Its shape and
  fill fields are ignored then (``ext_auto_shape_3``; the corpus's ``Significance_boxplot`` stores
  shape 5 and Fill 0 there and draws the plain automatic diamond).
* A group member states the default and Origin draws the head's symbol on every box.

Pure library: bytes in, dicts out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.curve_style_color import symbol_shape
from quantized.io.origin_project.opju_box_outliers import _SIZE_RANGE, _colour

__all__ = ["EXTREME_BYTES", "FENCE_IQR", "extreme_symbol"]

FENCE_IQR = 3.0  # an extreme value lies beyond this many IQRs from the nearer quartile
_AUTO_BIT = 0x10
_SHAPE, _FILL_FLAG, _SIZE, _EDGE, _FILL = 15, 16, 18, 22, 26
_PER_POINT = 500
_DEFAULT_SHAPE, _DEFAULT_FILL_FLAG = 2, 1
# every byte the Extreme node owns, other than the build byte (17), the pad (20, 21), the
# transparency (30, read by ``opju_box_alpha``) and the text-symbol byte (46), which the
# plain-record check still demands
EXTREME_BYTES = (_SHAPE, _FILL_FLAG, 18, 19, *range(22, 30))


def _read(flags: int, rec: bytes) -> dict[str, Any] | None:
    """One plot's Extreme node: ``{"auto": True, "size"?, "edge"?}`` or the own symbol
    ``{"shape", "solid", "size"?, "edge"?, "fill"?}``; ``None`` where a field cannot be read."""
    if len(rec) < 62 or rec[46] or rec[20] or rec[21]:  # text, pad (transparency: opju_box_alpha)
        return None
    raw = struct.unpack_from("<H", rec, _SIZE)[0]
    size = raw / _PER_POINT
    if raw and not _SIZE_RANGE[0] <= size <= _SIZE_RANGE[1]:
        return None
    edge = _colour(struct.unpack_from("<I", rec, _EDGE)[0])
    fill = _colour(struct.unpack_from("<I", rec, _FILL)[0])
    if edge is False or fill is False:
        return None
    out: dict[str, Any] = {}
    if raw:
        out["size"] = size
    if isinstance(edge, str):
        out["edge"] = edge
    if flags & _AUTO_BIT:
        return {"auto": True, **out}
    shape = symbol_shape(rec[_SHAPE])
    if shape is None or rec[_FILL_FLAG] not in (0, 1):
        return None
    out.update(shape=shape, solid=rec[_FILL_FLAG] == 0)
    if isinstance(fill, str):
        out["fill"] = fill
    return out


def extreme_symbol(
    pairs: Sequence[tuple[int, bytes] | None], outlier: dict[str, Any]
) -> tuple[bool, dict[str, Any] | None]:
    """``(readable, symbol)``: the symbol the extreme values wear when it differs from ``outlier``
    (the box layer's resolved outlier symbol, own or the automatic diamond), ``None`` as the
    symbol when it is the same, and ``readable`` False where it cannot be proven (a member that
    states something other than the head's or the default, an unread field)."""
    reads = [_read(*p) if p else None for p in pairs]
    if not reads or any(r is None for r in reads):
        return False, None
    head = reads[0]
    assert head is not None
    plain = {"auto": True}
    if any(r not in (head, plain) for r in reads[1:] if r is not None):
        return False, None
    if head.get("auto"):
        sym = {**outlier}
        for key in ("size", "edge"):
            if key in head:
                sym[key] = head[key]
    else:
        sym = head
    same = all(sym.get(k) == outlier.get(k) for k in ("shape", "solid", "size", "edge", "fill"))
    return True, None if same else sym
