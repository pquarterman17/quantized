"""Curve-record gates: what a decoded ``.opju`` curve must NOT be drawn as.

Both read the curve record ``curve_style_color.opju_style_record``
reconstructs from the curve token (the ``.opj`` curve-anchor layout).

**Step connects: withhold the line style.** Byte 17 is the line's connect
mode. A step plot is a LINE plot (byte 76 ``0xc8``; Origin's own
``DataPlot::GetPlotType()`` reads 200) whose points join by
horizontal-then-vertical steps; quantized draws ``"line"`` as straight
segments, so claiming it draws another curve. The style is dropped (the
curve keeps its binding, colour and width) -- never a wrong shape.
Evidence (Origin 2026b Student COM, 2026-11-15, ``tools/plot_corpus``): all
13 specimens built with ``layer.plotN.line.connect = 7`` (39 curves) store
byte 17 = 11; the same families built as plain lines (connect 2) store 1,
and the records differ in no other byte. Corpus: 0 of 7,103 decoded
line / scatter / line+symbol records carry 11. Only this value is proven:
the other byte-17 values (``docs/origin_re/curve_axis_fidelity.md``) are
not read -- the item-52 revert forbids inferring a connect mode without an
oracle.

Byte 17 = 12 is ``line.connect`` 8, step vertical (``cdf`` specimen: COM
``line_connect`` 8, PNG rises at each point's own X; the 25 real records
carrying 12 are all the cumulative-percent column of histogram + probability
pages): handled the same way, as ``"step_pre"`` (ledger F-129).

**Error-bar plots are not curves.** Byte 76 is Origin's plot type
(``0xc8`` = 200 line ...); ``0xe7`` = 231 and ``0xe9`` = 233 are the Y- and
X-error-bar plots (OriginLab ``plotxy`` ids; ``tools/plot_corpus`` README).
Such a DataPlot draws bars from the error column the token names, on the
curve its record's X field names (``opju_error_bars``: not the curve before
it). A curve bound to that column would be a phantom line: it is omitted
(``error_bar_plot``), its legend caption with it (``without_captions``
renumbers the rest, so no kept curve's caption changes), and its bars are
attached to the decorated curve as ``yErr`` where proven.

Evidence (Origin 2026b COM ``DataPlot::GetPlotType()`` per plot,
2026-11-15): the ``error_columns`` specimens' error tokens store 231 / 233
exactly where Origin reads 231 / 233. On the 36 real files carrying such
tokens, all 2,738 decoded tokens with byte 0xe7 / 0xe9 are Origin error-bar
plots (2,725 + 1 type-matched, 12 0xe7 tokens that Origin reads 233), and
none of the 1,731 decoded tokens with any other byte is. Every one was a
curve drawn against the wrong X before (the bar's own X is the Y it
decorates). Resolved legend captions of all 1,395 kept curves on those
layers are unchanged. (2026-11-15 numbers; ``opju_error_bars`` has the bars
recovered since.)
"""

from __future__ import annotations

from collections.abc import MutableMapping

__all__ = [
    "CONNECT_OFF",
    "ERROR_BAR_PLOTS",
    "PLOT_TYPE_OFF",
    "STEP_HORIZONTAL",
    "STEP_VERTICAL",
    "error_bar_reason",
    "withhold_step_style",
]

CONNECT_OFF = 17
STEP_HORIZONTAL = 11  # layer.plotN.line.connect 7
STEP_VERTICAL = 12  # layer.plotN.line.connect 8 (CDF specimen, ledger F-129)
PLOT_TYPE_OFF = 76
ERROR_BAR_PLOTS = frozenset({0xE7, 0xE9})  # plot 231 Y-error bar, 233 X-error bar


def withhold_step_style(curve: MutableMapping[str, str | float], record: bytes | None) -> None:
    """Drop ``curve["style"]`` when ``record`` is a step-connected line."""
    if (
        record is not None
        and len(record) > CONNECT_OFF
        and record[CONNECT_OFF] in (STEP_HORIZONTAL, STEP_VERTICAL)
    ):
        curve.pop("style", None)


def error_bar_reason(record: bytes | None) -> str:
    """``"error_bar_plot"`` when ``record`` is an error-bar DataPlot, else ``""``."""
    if (
        record is not None
        and len(record) > PLOT_TYPE_OFF
        and record[PLOT_TYPE_OFF] in ERROR_BAR_PLOTS
    ):
        return "error_bar_plot"
    return ""
