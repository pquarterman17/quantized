"""The cut-value note of a LINE plot's broken Y axis, in the export.

A plotted value strictly inside an elided stretch of a Y break is drawn in the break's gap,
not to scale (``calc.axis_break_cut``). The Stat plots say so (``calc.statplots_breaks``);
this is the line plot's twin. It asks the ONE predicate, ``axis_break_cut.cut_note``, about
the plotted values, read from the request's own arrays exactly as the canvas reads its payload
(``frontend/src/lib/axisBreakNote.ts``, pinned by ``tests/fixtures/wire/line_value_cut.json``):

* every series point with a finite x and a finite y (a blank cell, or a row with no x, draws
  nothing);
* every error-bar end (y plus or minus its magnitude) that differs from its own point -- a
  half with no size adds nothing;
* an analysis overlay only when no data series shares the axis (``calc.figure_overlay_scale``,
  the canvas' ``lib/overlayAutoscale.ts``).

The note is a one-line italic footnote in the figure's footer; nothing is moved or hidden.
Reading the request's arrays (not the drawn artists) matters: matplotlib draws the same point
twice (a line and its isolated-point marker) and each bar end twice (its cap and its stem).

Called by ``calc.figure_axes_late`` (a single figure and each panel of a page) and by
``calc.figure_break.render_breaks_impl`` (the panels of an X break, once, over all of them).
Pure layer: matplotlib only for the footnote text, imported when there is one.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from itertools import chain
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.axis_break_cut import cut_note
from quantized.calc.axis_break_math import normalize_breaks
from quantized.calc.figure_errorbars import _pair
from quantized.calc.figure_overlay_scale import OVERLAY_STYLE_KEY
from quantized.heavy_import import heavy_imports

__all__ = ["Y2_NOTE_PREFIX", "apply_line_cut_note", "line_cut_note"]

#: Said before the sentence of a break on the secondary Y axis (the screen twin: `lib/axisBreakNote.ts`).
Y2_NOTE_PREFIX = "Y2 axis: "

Spec = Mapping[str, Any] | None


def _breaks_of(y_fmt: Mapping[str, Any] | None, y_scale: str) -> Any:
    """The Axis dialog's Y breaks when the axis draws them (a linear Y), else ``None``."""
    if not y_fmt or y_scale != "linear":
        return None
    raw = y_fmt.get("breaks")
    return raw if raw and normalize_breaks(raw) else None


def _is_overlay(spec: Spec) -> bool:
    return bool(spec and spec.get(OVERLAY_STYLE_KEY))


def _plotted_values(
    x: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Spec] | None,
    spans: Sequence[Spec] | None,
    rows: NDArray[np.bool_] | None,
) -> list[float]:
    n = len(x)
    keep = np.isfinite(x) if rows is None else np.isfinite(x) & rows
    ys = [np.asarray(y, dtype=float)[:n] for _label, y in series]
    over = [_is_overlay(styles[i] if styles and i < len(styles) else None) for i in range(len(ys))]
    data_drawn = not all(over)
    out: list[float] = []
    for i, y in enumerate(ys):
        ok = keep[: len(y)] & np.isfinite(y)
        if not (over[i] and data_drawn):
            out.extend(y[ok].tolist())
        span = spans[i] if spans and i < len(spans) else None
        side = span.get("y") if isinstance(span, Mapping) else None
        pair = _pair(side, len(y)) if isinstance(side, Mapping) else None
        if pair is None:
            continue
        for end in (y + pair[1], y - pair[0]):  # the (2, N) array is [minus, plus]
            drawn = ok & np.isfinite(end) & (end != y)
            out.extend(end[drawn].tolist())
    return out


def line_cut_note(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Spec] | None,
    spans: Sequence[Spec] | None,
    y_fmt: Mapping[str, Any] | None,
    y_scale: str,
    rows: NDArray[np.bool_] | None = None,
) -> str | None:
    """The note for the values plotted at the rows ``rows`` (all rows when ``None``) of
    ``series``, or ``None`` when the Y axis has no break or no value lies inside one."""
    breaks = _breaks_of(y_fmt, y_scale)
    if breaks is None:
        return None
    xv = np.asarray(x, dtype=float)
    return cut_note(chain(_plotted_values(xv, series, styles, spans, rows)), breaks)


def apply_line_cut_note(
    ax: Any,
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Spec] | None,
    spans: Sequence[Spec] | None,
    y_fmt: Mapping[str, Any] | None,
    y_scale: str,
    rows: NDArray[np.bool_] | None = None,
    prefix: str = "",
) -> str | None:
    """Add :func:`line_cut_note` as a footer line of ``ax``'s figure; returns it (or ``None``).
    ``prefix`` names the axis when it is not the primary one (:data:`Y2_NOTE_PREFIX`)."""
    note = line_cut_note(x, series, styles, spans, y_fmt, y_scale, rows)
    if note:
        note = prefix + note
        with heavy_imports("quantized.calc.figure_point_label_place"):
            from quantized.calc.figure_point_label_place import footnote

        footnote(ax, note)
    return note
