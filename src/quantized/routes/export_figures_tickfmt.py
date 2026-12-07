"""A figure request's tick formats as the plain mappings ``calc.figure_ticks`` expects.

Moved out of ``export_figures_schema`` for its 500-line ceiling when Y2 and Y3+ date axes needed
the same date-aware step the left Y has (``axis_tick_fmt``). ``export_figures_schema`` re-exports
the names it always had; ``_ResolvedFigure`` is typed only (no import cycle at run time).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import TYPE_CHECKING, Any

from quantized.calc.axis_categories import XAxisKind, category_aware_x_fmt
from quantized.calc.axis_dates import date_aware_x_fmt

if TYPE_CHECKING:
    from quantized.routes.export_figures_schema import TickFormatSpec

__all__ = ["axis_tick_fmt", "secondary_tick_fmt", "tick_fmt", "with_time_pattern"]


def tick_fmt(spec: TickFormatSpec | None) -> dict[str, Any] | None:
    """``TickFormatSpec`` (route-layer pydantic) -> the plain mapping
    ``calc.figure_ticks.axis_tick_formatter`` expects (calc/ never imports
    pydantic -- see the layering guard)."""
    return spec.model_dump() if spec is not None else None


def with_time_pattern(fmt: Mapping[str, Any] | None, axis: XAxisKind) -> dict[str, Any] | None:
    """``fmt`` as a plain mapping; a date or clock format also carries the column's own display
    pattern, which decides its tick labels (``calc.time_patterns``)."""
    out = dict(fmt) if fmt is not None else None
    timed = out is not None and out.get("mode") in ("date", "time", "datetime", "clock")
    if out is not None and timed and axis.time_pattern:
        out["timePattern"] = axis.time_pattern
        out["timeKind"] = "time" if axis.is_clock else "date"
    return out


def axis_tick_fmt(fmt: Mapping[str, Any] | None, axis: XAxisKind) -> dict[str, Any] | None:
    """``fmt`` for a Y axis, date-aware like X: ``auto`` on a date or time-of-day axis draws it as
    one, as the screen does (the left Y's levels too)."""
    fmt = date_aware_x_fmt(fmt, axis.is_datetime, axis.is_clock, axis.is_date_only)
    return with_time_pattern(category_aware_x_fmt(fmt, axis.categories, axis.cat_base), axis)


def secondary_tick_fmt(spec: TickFormatSpec | None, axis: XAxisKind) -> dict[str, Any] | None:
    """``tick_fmt`` for Y2 or a Y3+ axis: the date step of the left Y, a number axis unchanged."""
    fmt = tick_fmt(spec)
    if axis.categories:  # a picked or text Y2: its levels at their positions
        cat = category_aware_x_fmt(fmt, axis.categories, axis.cat_base)
        return dict(cat) if cat is not None else None
    return axis_tick_fmt(fmt, axis) if axis.is_datetime or axis.is_clock else fmt
