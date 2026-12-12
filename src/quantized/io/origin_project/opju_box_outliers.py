"""A box plot's OUTLIER symbol: shape, size, edge and fill colour (ledger F-925, was F-886).

Origin keeps it in the plot's format tree at ``Groups/All/Outliers/OutlierSub`` (``AutoSymbol``,
``Shape``, ``Size``, ``EdgeColor``, ``FillColor``, ``Fill``). F-886 searched the curve record, the
``51`` chunk and ``_BCO2`` and found no byte: the symbol is in a FOURTH place, inside the plot's
own packed run (``opju_stat_labels.plot_runs``), in the plot's type-``0x75`` chunk (the chunk the
curve record's ``75 11 11 11`` opens). With the chunk start ``s`` in the EXPANDED run:

* ``s + 44``: a u16 of flags, ``0x303C`` while the symbol is automatic and ``0x3038`` once
  ``AutoSymbol`` is 0 (bit ``0x04``). The saved bytes of the two states are otherwise identical, a
  specimen's ``auto_off`` and ``auto_on_explicit`` differ only in this byte and in timestamps.
* ``s + 54``: the 62-byte record ``80 3f <shape> <fill flag> <size u16> <edge u32> <fill u32> ...``:
  shape in the numbering of the curve record (tree 9 is stored 18, ``symbol_shape``), ``Fill`` 1 =
  the fill colour (automatic: open), 0 = solid in the edge colour, size in 1/500 pt (0 = Origin's
  automatic size), colours ``0x01BBGGRR`` direct, a palette index (0-based) or ``0xFFFFFFF7``
  automatic (= the BORDER's colour for the edge, specimen ``own_border_red``).

Meaning (specimens ``box_outliers/*`` with Origin's pictures, read back after a reload):

* AutoSymbol 1 (every one of the 5,200 records of the public and owner corpus): Origin draws its
  own diamond and ignores the shape; the size and the edge colour DO apply (specimens
  ``auto_on_size_12``, ``auto_on_edge_red``). The app's outlier mark is not changed for it.
* AutoSymbol 0: the shape, size, colours and ``Fill`` are the author's. Read only when the rest
  of the record is the default: any other byte (a text symbol's character at ``+42``, a
  transparency, a changed extreme-outlier set) reads NOTHING.

Pure library: bytes in, dicts out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.curve_style_bar import colour_of
from quantized.io.origin_project.curve_style_color import ORIGIN_PALETTE, symbol_shape
from quantized.io.origin_project.opju_stat_labels import plot_runs

__all__ = ["outlier_symbol", "plot_outlier_records", "record_symbol"]

_CHUNK = 0x75
_FLAGS_AT, _RECORD_AT, _RECORD_LEN = 44, 54, 62
_AUTO_BIT = 0x04
_FLAGS_AUTO, _FLAGS_OWN = 0x303C, 0x3038
_AUTO_COLOUR = 0xFFFFFFF7
_PER_POINT = 500
_SIZE_RANGE = (1.0, 30.0)  # the app's own range for a symbol
# the default record (``outlier_auto_off``), every byte but the proven fields: shape (2), fill
# flag (3), size (4-5), edge (6-9), fill (10-13)
_DEFAULT = bytes.fromhex(
    "803f02010000f7fffffff7ffffff0002"
    "010300000000f7fffffff7ffffff0000"
    "00005000000000000000000000000000"
    "0000010101010100000000040000"
)
_FIELDS = range(2, 14)
# bytes that differ with the Origin build and never with a setting: +17 is 3 in 2026b and 0 in the
# files of the corpus (561 of 567 box plots), +59 is 4 or 3 / 5 (the corpus census)
_BUILD = (17, 59)
FIXED = tuple(i for i in range(_RECORD_LEN) if i not in _FIELDS and i not in _BUILD)


def plot_outlier_records(region: bytes) -> list[tuple[int, bytes] | None]:
    """``(flags, record)`` of every plot record's type-``0x75`` chunk of ``region``, in file order
    (``None`` for a run that has none or too short a one)."""
    out: list[tuple[int, bytes] | None] = []
    for e, starts in plot_runs(region):
        at = next((s for s in starts if e[s] == _CHUNK), None)
        if at is None or len(e) < at + _RECORD_AT + _RECORD_LEN:
            out.append(None)
            continue
        flags = struct.unpack_from("<H", e, at + _FLAGS_AT)[0]
        out.append((flags, e[at + _RECORD_AT : at + _RECORD_AT + _RECORD_LEN]))
    return out


def _colour(field: int) -> str | None | bool:
    """``#RRGGBB``; ``None`` for the automatic colour; ``False`` when a dword is neither."""
    if field == _AUTO_COLOUR:
        return None
    direct = field >> 24 == 1 or field < len(ORIGIN_PALETTE)
    rgb = colour_of(field, ORIGIN_PALETTE) if direct else None
    return rgb if rgb is not None else False


def record_symbol(flags: int, record: bytes) -> dict[str, Any] | None:
    """The author's outlier symbol of one plot, ``{"shape", "solid"?, "size"?, "edge"?, "fill"?}``,
    or ``None`` when the symbol is automatic or the record is not exactly a plain one."""
    if flags not in (_FLAGS_AUTO, _FLAGS_OWN) or flags & _AUTO_BIT or len(record) != _RECORD_LEN:
        return None
    if any(record[i] != _DEFAULT[i] for i in FIXED):
        return None
    shape = symbol_shape(record[2])
    fill_flag = record[3]
    if shape is None or fill_flag not in (0, 1):
        return None
    size_raw = struct.unpack_from("<H", record, 4)[0]
    size = size_raw / _PER_POINT
    if size_raw and not _SIZE_RANGE[0] <= size <= _SIZE_RANGE[1]:
        return None
    edge, fill = (_colour(struct.unpack_from("<I", record, at)[0]) for at in (6, 10))
    if edge is False or fill is False:
        return None
    out: dict[str, Any] = {"shape": shape, "solid": fill_flag == 0}
    if size_raw:
        out["size"] = size
    if edge:
        out["edge"] = edge
    if fill:
        out["fill"] = fill
    return out


def outlier_symbol(pairs: Sequence[tuple[int, bytes] | None]) -> dict[str, Any] | None:
    """The one outlier symbol of a box layer: the FIRST plot's (the group head's; a member states
    the default and Origin draws the head's, specimen ``all_set``). ``None`` when the symbol is
    automatic, a plot's record is missing, or a later plot states a symbol of its own that
    differs."""
    if not pairs or any(p is None for p in pairs):
        return None
    head = record_symbol(*pairs[0])  # type: ignore[misc]
    if head is None:
        return None
    for p in pairs[1:]:
        other = record_symbol(*p)  # type: ignore[misc]
        if other is not None and other != head:
            return None
    return head
