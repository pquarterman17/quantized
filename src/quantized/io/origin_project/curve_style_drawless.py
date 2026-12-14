"""A line + symbol plot that draws neither a line nor a symbol (F-1032), and vertical drop lines.

Such a plot is left out, by its mechanism, instead of being drawn as a line it is not:

* connect byte 17 = 0 (``get %C -l``: no line joins the points, F-542) and symbols hidden
  (``curve_style_color.symbols_hidden``: size 0, or its own shape 0, F-400 to F-402, F-431);
* then Origin draws nothing for the plot itself. What it may still draw is its **vertical drop
  lines** (bit 0 of byte 28: Plot Details > Drop Lines > Vertical, ``get %C -lv``), the vertical
  sticks of a reference pattern (Tsui XRD1 layers 5 and 6, "Yttrium oxide" / "Yttrium"). Such a plot
  is imported as a stick series in BOTH containers (``with_drop_lines``: ``style: "drops"`` +
  ``dropLines``, F-1040 for ``.opj``, F-1068 for ``.opju``, whose curve record is the same 519
  bytes, F-580); a plot with neither line, symbol nor drop lines is ``no_line_no_symbol``.

Byte 28 against Origin 2026b COM ``get %C -lv`` over every plot of the 64 ``.opj`` of the corpus
(1,873 plots): 8 of 8 drop-line plots carry 1 and the other 1,865 carry 0 (1,863) or 4 (2, the
HORIZONTAL drop lines ``-lh``, a different feature, never read here). The bit is bit 0, not the
whole byte: Origin 2026b specimens saved as ``.opju`` read 1 (``-lv``), 4 (``-lh``) and 5 (both);
over the corpus ``.opju`` (F-1068) the values 1 and 3 are exactly the plots COM calls ``-lv 1``
(197 of 197) and 0 and 2 exactly the ones it does not (5,000+, 0 contradicted).
"""

from __future__ import annotations

from quantized.io.origin_project.curve_style_color import symbols_hidden
from quantized.io.origin_project.curve_style_unset import draws_no_line

__all__ = ["NO_LINE_NO_SYMBOL", "drawless_reason", "has_drop_lines", "with_drop_lines"]

NO_LINE_NO_SYMBOL = "no_line_no_symbol"
_DROP_LINES_OFF = 28
_CONNECT_OFF = 17  # ``get %C -l``
_STYLE_OFF = 76
_LINE_PLOT = 0xC8  # Origin's plain Line plot (a line + symbol one is 0xCA)
# u16, 1/1000 pt: Plot Details > Drop Lines > Vertical width (``-lvw``), default 3000
_DROP_WIDTH_OFF = 282
_LINE_SYMBOL_KEYS = (
    "symbol",
    "symbolSize",
    "lineWidth",
    "lineStyle",
    "connect",
    "markerFill",
    "markerInterior",
    "markerAlpha",
    "markerEdge",
    "markerFillColor",
)  # what a stick-only plot does not draw
_DROP_WIDTH_MAX_PT = 36  # Origin's cut for ``-lvw`` (F-697)


def has_drop_lines(record: bytes | None) -> bool:
    """Vertical drop lines are on (bit 0 of byte 28, ``get %C -lv``)."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return False
    return bool(record[_DROP_LINES_OFF] & 1)


def drawless_reason(record: bytes | None) -> str:
    """``no_line_no_symbol`` for a plot that draws neither line, symbol nor drop lines, else ``""``
    (a plot whose only mark is its drop lines is kept: :func:`with_drop_lines` draws the sticks)."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return ""
    if not (draws_no_line(record) and symbols_hidden(record)):
        return ""
    return "" if has_drop_lines(record) else NO_LINE_NO_SYMBOL


def _sticks_only(record: bytes) -> bool:
    """A drop-line plot whose points are joined by no line and marked by no symbol. A line + symbol
    plot is read as in :func:`drawless_reason`; a plain LINE plot (``0xC8``) with connect byte 0
    draws no line (F-1068: ``get %C -l`` 0 on both corpus plots, ``reference_opju/XRD.opju``
    Graph2 and Graph4 layer 2, which Origin's saved preview draws as sticks alone; byte 17 equals
    ``-l`` on every one of the 5,600 plain line plots read, and 0 only on these two). Said only
    for a plot with drop lines: any other line plot stays continuous (ledger R-01)."""
    if record[_STYLE_OFF] == _LINE_PLOT:
        return record[_CONNECT_OFF] == 0
    return draws_no_line(record) and symbols_hidden(record)


def with_drop_lines(curve: dict[str, str | float], record: bytes | None) -> dict[str, str | float]:
    """``curve`` plus its vertical drop lines (``dropLines: "vertical"``, ``dropWidth`` in points
    where the record states a whole one). A plot with no line and no symbol becomes
    ``style: "drops"`` (the sticks alone, no symbol or line key kept). Only a line / scatter family
    plot carries them (a column or area plot has its own bars)."""
    if record is None or "plotType" in curve or not has_drop_lines(record):
        return curve
    out = dict(curve)
    out["dropLines"] = "vertical"
    end = _DROP_WIDTH_OFF + 2
    width = int.from_bytes(record[_DROP_WIDTH_OFF:end], "little") if len(record) >= end else 0
    if width and width % 1000 == 0 and width // 1000 <= _DROP_WIDTH_MAX_PT:
        out["dropWidth"] = width // 1000
    if _sticks_only(record):
        out["style"] = "drops"
        for key in _LINE_SYMBOL_KEYS:
            out.pop(key, None)
    return out
