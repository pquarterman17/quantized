"""The last layers of one series axes (``calc.figure.draw_series_axes``), after its limits
are final: inset-graph layers, analysis overlays, point labels, and the broken Y axis' note
of values drawn inside the elided stretch (``calc.figure_cut_note``).

Split out of ``calc.figure`` to keep it under the module-size ceiling; the order is the one
``draw_series_axes`` always ran them in.
Pure layer: data in -> artists on the passed axes.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_cut_note import apply_line_cut_note
from quantized.calc.figure_cut_note_x import apply_x_cut_note
from quantized.calc.figure_layers import apply_layers
from quantized.calc.figure_overlays_draw import apply_overlays
from quantized.calc.figure_point_labels import apply_point_labels

__all__ = ["apply_late_layers"]


def apply_late_layers(
    ax: Any,
    xv: Any,
    series: Sequence[tuple[str, Any]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    ov: Mapping[str, Any],
    artists: list[Any],
    x_scale: str,
    y_scale: str,
    y_fmt: Mapping[str, Any] | None,
    error_spans: Sequence[Mapping[str, Any] | None] | None = None,
    x_fmt: Mapping[str, Any] | None = None,
) -> None:
    apply_layers(ax, ov)  # inset graphs of other data, images, tables (calc.figure_layers)
    apply_overlays(ax, xv, series, series_styles, ov, artists, x_scale, y_scale)
    apply_point_labels(ax, ov, artists, series_styles)  # the laid-out list (gap audit 8)
    # A turned plot too (horizontal bars): the value axis moves, the values do not.
    apply_line_cut_note(ax, xv, series, series_styles, error_spans, y_fmt, y_scale)
    apply_x_cut_note(ax, xv, series, series_styles, x_fmt, x_scale)
