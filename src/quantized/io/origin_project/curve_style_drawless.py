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

from quantized.io.origin_project.curve_style_color import _explicit_rgb, symbols_hidden
from quantized.io.origin_project.curve_style_unset import draws_no_line

__all__ = [
    "NO_LINE_NO_SYMBOL",
    "ONLY_TEXT_LABELS",
    "drawless_reason",
    "drop_line_mode",
    "has_drop_lines",
    "with_drop_lines",
]

NO_LINE_NO_SYMBOL = "no_line_no_symbol"
# A scatter plot whose symbols are too small to see and whose data labels are on (F-1675): the plot
# is its labels, which a page builder places as text. 55 plots in each of three corpus projects, all
# of 0.01 pt; the next larger size of the corpus is 0.5 pt, which Origin draws as a dot.
ONLY_TEXT_LABELS = "only_text_labels"
_SCATTER = 0xC9
_SYMBOL_SIZE_OFF, _UNSEEN_SIZE = 25, 25  # u16 in 1/500 pt: below 0.05 pt
_LABEL_OFF, _LABELS_ON = 372, 0x10  # opju_data_labels
_DROP_LINES_OFF = 28
_HORIZONTAL_BIT = 4  # ``get %C -lh`` (F-1120)
_CONNECT_OFF = 17  # ``get %C -l``
_STYLE_OFF = 76
_LINE_PLOT = 0xC8  # Origin's plain Line plot (a line + symbol one is 0xCA)
# Plot Details > Drop Lines, per direction: the width u16 (1/500 pt, ``-lvw`` / ``-lhw``) and the
# colour u32 (an ocolor: the 0-based classic palette, ``0x01BBGGRR``, or ``0xFFFFFFF7`` = the
# plot's own; ``-lvc`` / ``-lhc`` read it + 1) of the vertical and horizontal drop lines (F-1120).
_VERT_WIDTH_OFF, _VERT_COLOR_OFF = 164, 166
_HORZ_WIDTH_OFF, _HORZ_COLOR_OFF = 148, 150
_DEFAULT_WIDTH = 250  # 0.5 pt, what an unset plot draws (Origin's PNG: 2 px at 4 px / pt)
_WIDTH_UNIT = 500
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
    "markerEdgeWidth",
)  # what a stick-only plot does not draw
_DROP_WIDTH_MAX_PT = 8  # the app's own drop-line width range (0.25 to 8 pt)


def has_drop_lines(record: bytes | None) -> bool:
    """Vertical drop lines are on (bit 0 of byte 28, ``get %C -lv``)."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return False
    return bool(record[_DROP_LINES_OFF] & 1)


def drop_line_mode(record: bytes | None) -> str:
    """Which drop lines the plot draws: ``"vertical"`` (bit 0, ``-lv``), ``"horizontal"`` (bit 2,
    ``-lh``), ``"both"`` or ``""`` (F-1120)."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return ""
    bits = record[_DROP_LINES_OFF]
    vertical, horizontal = bool(bits & 1), bool(bits & _HORIZONTAL_BIT)
    if vertical and horizontal:
        return "both"
    return "vertical" if vertical else "horizontal" if horizontal else ""


def drawless_reason(record: bytes | None) -> str:
    """``no_line_no_symbol`` for a plot that draws neither line, symbol nor drop lines, else ``""``
    (a plot whose only mark is its drop lines is kept: :func:`with_drop_lines` draws the sticks)."""
    if record is None or len(record) <= _DROP_LINES_OFF:
        return ""
    if _text_only(record):
        return ONLY_TEXT_LABELS
    if not (draws_no_line(record) and symbols_hidden(record)):
        return ""
    return "" if drop_line_mode(record) else NO_LINE_NO_SYMBOL


def _text_only(record: bytes) -> bool:
    size = int.from_bytes(record[_SYMBOL_SIZE_OFF : _SYMBOL_SIZE_OFF + 2], "little")
    return (
        len(record) > _LABEL_OFF
        and record[_STYLE_OFF] == _SCATTER
        and 0 < size < _UNSEEN_SIZE
        and bool(record[_LABEL_OFF] & _LABELS_ON)
        and not drop_line_mode(record)
    )


def _has(record: bytes, off: int) -> bool:
    return len(record) >= off + 4


def _drop_width(record: bytes, off: int) -> float | None:
    """A drop line's width in points: the default 0.5, or a whole number of points up to 8 (the
    values COM reads back as ``-lvw`` / ``-lhw`` and Origin's PNG draws in proportion); any other
    stored value is not claimed."""
    if len(record) < off + 2:
        return None
    raw = int.from_bytes(record[off : off + 2], "little")
    if raw == _DEFAULT_WIDTH:
        return raw / _WIDTH_UNIT
    pts, rest = divmod(raw, _WIDTH_UNIT)
    return float(pts) if rest == 0 and 1 <= pts <= _DROP_WIDTH_MAX_PT else None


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
    """``curve`` plus its drop lines (``dropLines`` ``"vertical"`` / ``"horizontal"`` / ``"both"``;
    ``dropWidth`` in points and ``dropColor`` where the record states them, F-1120). A plot with no
    line and no symbol becomes ``style: "drops"`` (the sticks alone, no symbol or line key kept).
    Only a line / scatter family plot carries them: Origin draws none for a column or bar plot
    (F-1121, pixel-identical to the same plot without them)."""
    mode = drop_line_mode(record)
    if record is None or "plotType" in curve or not mode:
        return curve
    out = dict(curve)
    out["dropLines"] = mode
    offs = [
        off
        for on, off in (
            (mode in ("vertical", "both"), (_VERT_WIDTH_OFF, _VERT_COLOR_OFF)),
            (mode in ("horizontal", "both"), (_HORZ_WIDTH_OFF, _HORZ_COLOR_OFF)),
        )
        if on
    ]
    widths = {_drop_width(record, w) for w, _c in offs}
    width = next(iter(widths))
    if len(widths) == 1 and width is not None:
        out["dropWidth"] = width
    colors = {_explicit_rgb(record, c) if _has(record, c) else None for _w, c in offs}
    color = next(iter(colors))
    if len(colors) == 1 and color is not None:  # directions that differ are not claimed
        out["dropColor"] = color
    if _sticks_only(record):
        out["style"] = "drops"
        for key in _LINE_SYMBOL_KEYS:
            out.pop(key, None)
    return out
