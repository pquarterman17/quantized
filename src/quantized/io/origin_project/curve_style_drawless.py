"""A line + symbol plot that draws neither a line nor a symbol (F-1032).

Such a plot is left out, by its mechanism, instead of being drawn as a line it is not:

* connect byte 17 = 0 (``get %C -l``: no line joins the points, F-542) and symbols hidden
  (``curve_style_color.symbols_hidden``: size 0, or its own shape 0, F-400 to F-402, F-431);
* then Origin draws nothing for the plot itself. What it may still draw is its **vertical drop
  lines** (byte 28 = 1: Plot Details > Drop Lines > Vertical, ``get %C -lv``), the vertical sticks
  of a reference pattern (Tsui XRD1 layers 5 and 6, "Yttrium oxide" / "Yttrium").
  An ``.opj`` plot is
  imported as a stick series (``with_drop_lines``: ``style: "drops"`` + ``dropLines``, F-1040); an
  ``.opju`` plot is still left out as ``drop_lines_not_drawn`` (the flag is not proven in that
  container; the connected line of the plain reading zig-zags across X: a wrong picture).

Byte 28 against Origin 2026b COM ``get %C -lv`` over every plot of the 64 ``.opj`` of the corpus
(1,873 plots): 8 of 8 drop-line plots carry 1 and the other 1,865 carry 0 (1,863) or 4 (2, a
different feature, never read here).
"""

from __future__ import annotations

from quantized.io.origin_project.curve_style_color import symbols_hidden
from quantized.io.origin_project.curve_style_unset import draws_no_line

__all__ = ["DROP_LINES_NOT_DRAWN", "NO_LINE_NO_SYMBOL", "drawless_reason", "with_drop_lines"]

DROP_LINES_NOT_DRAWN = "drop_lines_not_drawn"
NO_LINE_NO_SYMBOL = "no_line_no_symbol"
_DROP_LINES_OFF = 28
# u16, 1/1000 pt: Plot Details > Drop Lines > Vertical width (``-lvw``), default 3000
_DROP_WIDTH_OFF = 282
_LINE_SYMBOL_KEYS = (
    "symbol", "symbolSize", "lineWidth", "lineStyle", "connect",
    "markerFill", "markerInterior", "markerAlpha", "markerEdge", "markerFillColor",
)  # what a stick-only plot does not draw
_DROP_WIDTH_MAX_PT = 36  # Origin's cut for ``-lvw`` (F-697)


def has_drop_lines(record: bytes | None) -> bool:
    """Vertical drop lines are on (byte 28 = 1, ``get %C -lv``)."""
    return record is not None and len(record) > _DROP_LINES_OFF and record[_DROP_LINES_OFF] == 1


def drawless_reason(record: bytes | None, *, sticks_drawn: bool = False) -> str:
    """The omission reason of a plot that draws neither line nor symbol (``""`` for any other):
    ``drop_lines_not_drawn`` when it shows vertical drop lines, else ``no_line_no_symbol``.
    ``sticks_drawn`` (the ``.opj`` reader, :func:`with_drop_lines`) keeps a drop-line plot: its
    sticks ARE the picture. The ``.opju`` reader has not proven the flag: it keeps the note."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return ""
    if not (draws_no_line(record) and symbols_hidden(record)):
        return ""
    if has_drop_lines(record):
        return "" if sticks_drawn else DROP_LINES_NOT_DRAWN
    return NO_LINE_NO_SYMBOL


def with_drop_lines(curve: dict[str, str | float], record: bytes) -> dict[str, str | float]:
    """``curve`` plus its vertical drop lines (``dropLines: "vertical"``, ``dropWidth`` in points
    where the record states a whole one). A plot with no line and no symbol becomes
    ``style: "drops"`` (the sticks alone, no symbol or line key kept). Only a line / scatter family
    plot carries them (a column or area plot has its own bars)."""
    if "plotType" in curve or not has_drop_lines(record):
        return curve
    out = dict(curve)
    out["dropLines"] = "vertical"
    end = _DROP_WIDTH_OFF + 2
    width = int.from_bytes(record[_DROP_WIDTH_OFF:end], "little") if len(record) >= end else 0
    if width and width % 1000 == 0 and width // 1000 <= _DROP_WIDTH_MAX_PT:
        out["dropWidth"] = width // 1000
    if draws_no_line(record) and symbols_hidden(record):
        out["style"] = "drops"
        for key in _LINE_SYMBOL_KEYS:
            out.pop(key, None)
    return out
