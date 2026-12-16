"""A line filled BETWEEN itself and another plot of its layer (ledger F-950, F-945).

Origin's Plot Details, Line tab, "Fill Area Under Curve" with "Fill to: next data plot" fills the
area between the plot and a later plot of the same layer: one colour where the plot lies below
the other ("Fill Above Curve", the region ABOVE the plot) and one where it lies above ("Fill
Below Curve"). It is one of the plot's fill-area modes (``LineFillArea`` 9 in the format tree).

Proven by controlled specimens (``tools/plot_corpus/fill_between_w35.py``: three crossing line
plots, one option changed per saved copy, each read back from the format tree and exported as a
picture) and judged on every corpus project (``fill_between_corpus_w35.py``: Origin's own
``LineFillArea`` over 27 projects, 88 fill-between plots, 0 elsewhere):

* the mode: byte 84 bit ``0x10`` with byte 28 not 0 (``LineFillArea`` 9; the other fill-area modes
  leave byte 84 at 0 and fill to the layer, not to a plot);
* the colour above the plot: dword 194 (the fill colour of a bar, F-650); below: dword 222; both
  are colour dwords as everywhere in the record (``curve_style_bar.colour_of``);
* the opacity: the fill's own transparency, byte 286 (``round(b * 100 / 255)`` percent, F-659),
  when byte 173 bit 1 is set ("do not follow the line"); otherwise the LINE's transparency,
  byte 156 (the same scale). The tree's ``Transparency`` / ``/Global/LineTransparency`` equal
  it for 88 of 88 plots.

The plot it fills against is another object (``opju_fill_offset``): ``FillToNextOffset`` is not
in this record. The fields are ONLY claimed for a line (200) or line + symbol (202) plot whose two
colours are explicit; an automatic, none or by-point colour claims nothing (fail closed).

Pure library: record bytes in, fields out.
"""

from __future__ import annotations

import struct
from collections.abc import Sequence
from typing import Any

from quantized.io.origin_project.curve_style_bar import colour_of

__all__ = ["fill_area_not_drawn", "fill_between_fields", "is_fill_between"]

_KINDS = frozenset({200, 202})  # line, line + symbol (byte 76)
_FILL_MODE_OFF = 28  # not 0: a fill area is on
_BETWEEN_OFF, _BETWEEN_BIT = 84, 0x10  # "fill to the next plot"
_ABOVE_OFF = 194  # colour dword of the region above the plot
_BELOW_OFF = 222  # colour dword of the region below the plot
_LINE_TRANS_OFF = 156  # the line's transparency, 0..255
_OWN_TRANS_FLAG_OFF, _OWN_TRANS_BIT = 173, 0x02  # set: the fill has its own transparency
_FILL_TRANS_OFF = 286  # the fill's own transparency, 0..255


def is_fill_between(record: bytes) -> bool:
    """Whether the record is a line filled to another plot (the mode only, no colours)."""
    return (
        len(record) > _FILL_TRANS_OFF
        and record[76] in _KINDS
        and record[_FILL_MODE_OFF] != 0
        and bool(record[_BETWEEN_OFF] & _BETWEEN_BIT)
    )


def fill_area_not_drawn(record: bytes) -> bool:
    """Whether a line plot has "Fill Area Under Curve" on and nothing draws it (F-1352).

    Byte 28 bit 1 is the fill-area flag: 0 on the control specimen, 2 on every ``LineFillArea``
    specimen 1 to 8 and on the nine "next plot" ones (``fill_between_w35``); no plot of the 35
    corpus projects Origin read back has it without ``LineFillArea`` 9. Which side it fills to is
    not in the record (specimens 1 to 8 differ only in byte 30, unmapped), so a fill that is not
    the proven between-two-plots one is left undrawn and says so.
    """
    return len(record) > _FILL_TRANS_OFF and record[76] in _KINDS and bool(record[28] & 2)


def fill_between_fields(record: bytes, palette: Sequence[str]) -> dict[str, Any]:
    """``{"fillBetween": {"above": "#rrggbb", "below": "#rrggbb", "alpha": 0..1}}`` for a
    fill-between plot with two explicit colours, else ``{}``."""
    if not is_fill_between(record):
        return {}
    above = colour_of(struct.unpack_from("<I", record, _ABOVE_OFF)[0], palette)
    below = colour_of(struct.unpack_from("<I", record, _BELOW_OFF)[0], palette)
    if above is None or below is None:
        return {}
    own = bool(record[_OWN_TRANS_FLAG_OFF] & _OWN_TRANS_BIT)
    percent = round(record[_FILL_TRANS_OFF if own else _LINE_TRANS_OFF] * 100 / 255)
    return {"fillBetween": {"above": above, "below": below, "alpha": round(1.0 - percent / 100, 2)}}
