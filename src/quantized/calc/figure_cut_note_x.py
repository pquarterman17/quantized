"""The cut-value note of a broken X axis (``AxisFormat.breakLook.one``).

Twin of ``frontend/src/lib/axisBreakNoteX.ts``: an x value strictly inside an elided stretch is
drawn in the break's gap, not to scale, and the export says so in the one sentence the broken Y
axis uses (``calc.axis_break_cut.cut_note``). A row counts when some series is drawn there.
Pure layer: data in -> a footer line on the figure.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.axis_break_cut import cut_note
from quantized.calc.axis_break_look import read_break_look
from quantized.calc.axis_break_math import normalize_breaks
from quantized.calc.figure_overlay_scale import OVERLAY_STYLE_KEY
from quantized.heavy_import import heavy_imports

__all__ = ["apply_x_cut_note", "x_cut_note"]

Spec = Mapping[str, Any] | None


def x_cut_note(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Spec] | None,
    x_fmt: Mapping[str, Any] | None,
    x_scale: str,
) -> str | None:
    """The note, or ``None`` when X is not one broken axis or no drawn x lies inside a break."""
    if not x_fmt or x_scale != "linear":
        return None
    breaks = normalize_breaks(x_fmt.get("breaks"))
    if not breaks or not read_break_look(x_fmt.get("breakLook"), breaks)[0]:
        return None
    xv = np.asarray(x, dtype=float)
    drawn = np.zeros(xv.shape, dtype=bool)
    for i, (_label, y) in enumerate(series):
        spec = styles[i] if styles and i < len(styles) else None
        if spec and spec.get(OVERLAY_STYLE_KEY):
            continue
        yv = np.asarray(y, dtype=float)[: len(xv)]
        drawn[: len(yv)] |= np.isfinite(yv)
    return cut_note(xv[drawn & np.isfinite(xv)].tolist(), breaks)


def apply_x_cut_note(
    ax: Any,
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    styles: Sequence[Spec] | None,
    x_fmt: Mapping[str, Any] | None,
    x_scale: str,
) -> str | None:
    """Add :func:`x_cut_note` as a footer line of ``ax``'s figure; returns it (or ``None``)."""
    note = x_cut_note(x, series, styles, x_fmt, x_scale)
    if note:
        with heavy_imports("quantized.calc.figure_point_label_place"):
            from quantized.calc.figure_point_label_place import footnote

        footnote(ax, note)
    return note
