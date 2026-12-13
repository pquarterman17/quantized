"""A line + symbol plot that draws neither a line nor a symbol (F-1032).

Such a plot is left out, by its mechanism, instead of being drawn as a line it is not:

* connect byte 17 = 0 (``get %C -l``: no line joins the points, F-542) and symbols hidden
  (``curve_style_color.symbols_hidden``: size 0, or its own shape 0, F-400 to F-402, F-431);
* then Origin draws nothing for the plot itself. What it may still draw is its **vertical drop
  lines** (byte 28 = 1: Plot Details > Drop Lines > Vertical, ``get %C -lv``), the vertical sticks
  of a reference pattern (Tsui XRD1 layers 5 and 6, "Yttrium oxide" / "Yttrium"). The app has no
  drop-line series, and the plot used to arrive as the connected line the plain line + symbol
  reading gives, which zig-zags across X where the data is not sorted: a wrong picture.

Byte 28 against Origin 2026b COM ``get %C -lv`` over every plot of the 64 ``.opj`` of the corpus
(1,873 plots): 8 of 8 drop-line plots carry 1 and the other 1,865 carry 0 (1,863) or 4 (2, a
different feature, never read here).
"""

from __future__ import annotations

from quantized.io.origin_project.curve_style_color import symbols_hidden
from quantized.io.origin_project.curve_style_unset import draws_no_line

__all__ = ["DROP_LINES_NOT_DRAWN", "NO_LINE_NO_SYMBOL", "drawless_reason"]

DROP_LINES_NOT_DRAWN = "drop_lines_not_drawn"
NO_LINE_NO_SYMBOL = "no_line_no_symbol"
_DROP_LINES_OFF = 28


def drawless_reason(record: bytes | None) -> str:
    """The omission reason of a plot that draws neither line nor symbol (``""`` for any other):
    ``drop_lines_not_drawn`` when it shows vertical drop lines, else ``no_line_no_symbol``."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return ""
    if not (draws_no_line(record) and symbols_hidden(record)):
        return ""
    return DROP_LINES_NOT_DRAWN if record[_DROP_LINES_OFF] == 1 else NO_LINE_NO_SYMBOL
