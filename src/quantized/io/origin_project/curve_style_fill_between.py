"""A line filled BETWEEN itself and another plot of its layer (ledger F-950, F-945, F-1361).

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

**``LineFillArea`` 8** (F-1361) fills between the plot and the later plot the same way, in ONE
colour on both sides (the band of a confidence interval, the cells of ``sm_prediction_transition``).
Its record signature is byte 28 bit 1, byte 30 bit ``0x40``, byte 85 bit ``0x08`` and byte 84 bit
``0x10`` clear; the colour is dword 194 (``Patterns/All/Fill/FillColor``). Specimens
(``fill_between_w35.py`` ``m8r*``) read the signature off Origin's own ``LineFillArea``, picture and
saved bytes; Origin's own ``LineFillArea`` over the 13 projects whose records carry it
(``cleaned_data``, ten ``sm_*`` books, ``SOP_meas``, ``XPS_in_situ``) equals the signature plot
for plot: 118 of 118 mode 8, 0 elsewhere. The fill's
own transparency flag is byte 157 bit 1 here (byte 173 bit 1 for mode 9), its value byte 286, else
the line's byte 156. The modes 1 to 7 are NOT drawn (F-1361: where their record bytes tell them
apart the pictures show a fill to the layer's bottom, to the chord, to the top, to the sides).

The plot it fills against is another object (``opju_fill_offset``): ``FillToNextOffset`` is not
in this record. The fields are ONLY claimed for a line (200) or line + symbol (202) plot whose two
colours are explicit; an automatic, none or by-point colour claims nothing (fail closed).

Pure library: record bytes in, fields out.
"""

from __future__ import annotations

import struct
from collections.abc import Mapping, Sequence
from typing import Any

from quantized.io.origin_project.curve_style_bar import colour_of

__all__ = [
    "fill_area_not_drawn",
    "fill_between_fields",
    "fill_between_mode",
    "fill_between_undrawn",
    "is_fill_between",
]

_KINDS = frozenset({200, 202})  # line, line + symbol (byte 76)
_FILL_MODE_OFF = 28  # not 0: a fill area is on
_BETWEEN_OFF, _BETWEEN_BIT = 84, 0x10  # "fill to the next plot" (``LineFillArea`` 9)
_ONE_COLOUR_OFF, _ONE_COLOUR_BIT = 85, 0x08  # ``LineFillArea`` 8: between plots, one colour
_NEXT_OFF, _NEXT_BIT = 30, 0x40  # the fill reaches another plot (8 and 9; also 5 and 7)
_ABOVE_OFF = 194  # colour dword of the region above the plot
_BELOW_OFF = 222  # colour dword of the region below the plot
_LINE_TRANS_OFF = 156  # the line's transparency, 0..255
_OWN_TRANS_FLAG_OFF, _OWN_TRANS_BIT = 173, 0x02  # set: the fill has its own transparency
_OWN_TRANS_FLAG_ONE = 157  # the same flag (bit 1) of a ``LineFillArea`` 8 record
_FILL_TRANS_OFF = 286  # the fill's own transparency, 0..255


def fill_between_mode(record: bytes) -> int | None:
    """9 for a line filled to another plot in two colours, 8 for one colour, else ``None``
    (the mode's signature only, no colours)."""
    if len(record) <= _FILL_TRANS_OFF or record[76] not in _KINDS or not record[_FILL_MODE_OFF]:
        return None
    if record[_BETWEEN_OFF] & _BETWEEN_BIT:
        return 9
    if (
        record[_FILL_MODE_OFF] & 2
        and record[_ONE_COLOUR_OFF] & _ONE_COLOUR_BIT
        and record[_NEXT_OFF] & _NEXT_BIT
    ):
        return 8
    return None


def is_fill_between(record: bytes) -> bool:
    """Whether the record is a line filled to another plot in two colours (``LineFillArea`` 9, the
    mode only, no colours); mode 8, one colour, is ``fill_between_mode``."""
    return fill_between_mode(record) == 9


def fill_area_not_drawn(record: bytes) -> bool:
    """Whether a line plot has "Fill Area Under Curve" on and nothing draws it (F-1352).

    Byte 28 bit 1 is the fill-area flag: 0 on the control specimen, 2 on every ``LineFillArea``
    specimen 1 to 8 and on the nine "next plot" ones (``fill_between_w35``); no plot of the 35
    corpus projects Origin read back has it without ``LineFillArea`` 9. A fill that is not the
    proven between-two-plots one (modes 8 and 9) is left undrawn and says so: modes 1, 10, 11 and
    12 share one record signature and the others fill to the layer, a chord or its top (F-1361).
    """
    return len(record) > _FILL_TRANS_OFF and record[76] in _KINDS and bool(record[28] & 2)


def fill_between_fields(record: bytes, palette: Sequence[str]) -> dict[str, Any]:
    """``{"fillBetween": {"above": "#rrggbb", "below": "#rrggbb", "alpha": 0..1}}`` for a
    fill-between plot with two explicit colours (one for mode 8), else ``{}``."""
    mode = fill_between_mode(record)
    if mode is None:
        return {}
    above = colour_of(struct.unpack_from("<I", record, _ABOVE_OFF)[0], palette)
    below = (
        above if mode == 8 else colour_of(struct.unpack_from("<I", record, _BELOW_OFF)[0], palette)
    )
    if above is None or below is None:
        return {}
    flag = record[_OWN_TRANS_FLAG_ONE if mode == 8 else _OWN_TRANS_FLAG_OFF]
    own = bool(flag & _OWN_TRANS_BIT)
    percent = round(record[_FILL_TRANS_OFF if own else _LINE_TRANS_OFF] * 100 / 255)
    return {"fillBetween": {"above": above, "below": below, "alpha": round(1.0 - percent / 100, 2)}}


def fill_between_undrawn(figure: Mapping[str, Any]) -> bool:
    """Whether a page holds a fill between plots the app cannot draw (F-1361, F-1380).

    The canvas and the export fill between two plots of ONE book
    (``frontend/src/lib/originFillBetween.ts``) or, on a page of several books, between plots of
    DIFFERENT books (``originOverlayFill.ts``: the ``sm_*`` pages, one book per plot, whose cells
    Origin's own picture confirms) or of the SAME book on a page of several (``XPS_in_situ``,
    F-1430: the target is the plot the band names as its ``partner``).
    A page with a curve left out or a row filter draws no band and a target past the last plot has
    none to fill to. The page says so, as for any other area fill nothing draws."""
    curves = figure.get("curves")
    if not isinstance(curves, list):
        return False
    bands = [(k, c) for k, c in enumerate(curves) if isinstance(c, dict) and c.get("fillBetween")]
    if not bands:
        return False
    if figure.get("curve_sheet_omitted"):
        return True
    if any(isinstance(c, dict) and (c.get("rowFilter") or c.get("xRows")) for c in curves):
        return True
    for k, c in bands:
        fb = c["fillBetween"]
        if (p := fb.get("partner")) is not None:  # named by book and column (opju_fill_offset)
            names = {(o.get("book"), o.get("y")) for o in curves if isinstance(o, dict)}
            if (p["book"], p["y"]) not in names:
                return True
        elif k + max(int(fb.get("offset") or 0), 1) >= len(curves):
            return True
    return False
