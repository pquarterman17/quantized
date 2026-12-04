"""What the plotted X column holds, as a figure request carries it.

The worksheet's column format (a date, a time of day) lives in the frontend's ``columnProps``,
which the server never sees: a request that draws a date axis carries the kind and pattern of
its X column here. Without it the importers' flags decide (``calc.axis_dates.x_time_kind``).
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from quantized.calc.axis_categories import XAxisKind, x_axis_kind
from quantized.datastruct import DataStruct

__all__ = ["XTime", "XTimeFields", "resolve_x_axis", "x_title_unit"]


class XTime(BaseModel):
    """``date`` is epoch seconds (UTC), ``time`` seconds since midnight; ``pattern`` is the
    column's display pattern (a closed list in ``lib/columnTime.ts``). The axis draws its own
    date ticks."""

    kind: Literal["date", "time"]
    pattern: str = ""


class XTimeFields(BaseModel):
    """Mixed into ``FigureRequest``."""

    x_time: XTime | None = None


def resolve_x_axis(ds: DataStruct, x_key: int | str | None, x_time: XTime | None) -> XAxisKind:
    """The X axis kind of the plotted column: a date axis, a clock, a text X's labels or a
    number line."""
    col = ds.values[:, x_key] if isinstance(x_key, int) and 0 <= x_key < ds.n_channels else None
    return x_axis_kind(
        ds.metadata,
        x_key,
        ds.time,
        labels=ds.labels,
        x_time=x_time.model_dump() if x_time else None,
        x_values=col,
    )


def x_title_unit(kind: XAxisKind, unit: str) -> str:
    """The unit of an automatic X title. A date or clock X is read as one: the importer's raw
    "s" is no unit of its ticks (the screen's ``uplotOpts`` draws the same title)."""
    return "" if (kind.is_datetime or kind.is_clock) and unit.strip() == "s" else unit
