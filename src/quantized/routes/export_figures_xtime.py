"""What the plotted X column holds, as a figure request carries it.

The worksheet's column format (a date, a time of day) lives in the frontend's ``columnProps``,
which the server never sees: a request that draws a date axis carries the kind and pattern of
its X column here. Without it the importers' flags decide (``calc.axis_dates.x_time_kind``).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any, Literal, NamedTuple

from pydantic import BaseModel, Field, FiniteFloat, model_validator

from quantized.calc.axis_categories import XAxisKind, x_axis_kind
from quantized.calc.axis_dates import is_date_only, x_time_kind
from quantized.calc.axis_levels import apply_levels
from quantized.calc.time_patterns import is_known_pattern
from quantized.datastruct import DataStruct

__all__ = [
    "SecondaryAxes",
    "XTime",
    "XTimeFields",
    "resolve_axes",
    "resolve_secondary_axes",
    "resolve_x_axis",
    "resolve_y_axis",
    "x_title_unit",
]


class XTime(BaseModel):
    """``date`` is epoch seconds (UTC), ``time`` seconds since midnight; ``pattern`` is the
    column's display pattern (a closed list in ``lib/columnTime.ts``). The axis draws its own
    date ticks."""

    kind: Literal["date", "time"]
    pattern: str = ""


class CatAxis(BaseModel):
    """The levels of a category axis (``calc.axis_levels``): the values (codes) in axis order, and
    their labels."""

    values: list[float] = Field(min_length=1, max_length=200)
    labels: list[str] = Field(min_length=1, max_length=200)

    @model_validator(mode="after")
    def _same_length(self) -> CatAxis:
        if len(self.values) != len(self.labels):
            raise ValueError("a category axis needs one label for each level")
        return self


class XTimeFields(BaseModel):
    """Mixed into ``FigureRequest``."""

    x_time: XTime | None = None
    # The left Y axis, when every curve on it is a date or time column (``resolve_y_axis``).
    y_time: XTime | None = None
    # Y2, when every curve on it is a date or time column (``resolve_secondary_axes``); Y3+ carry
    # theirs on each ``y_axes`` entry.
    y2_time: XTime | None = None
    # A picked or text column's levels on X / the left Y (``calc.axis_levels``).
    x_cat: CatAxis | None = None
    y_cat: CatAxis | None = None
    # The tick positions the canvas drew on a date / clock / probability axis (the live export
    # only; ``calc.figure_drawn_ticks`` takes them while they still span the exported view).
    x_ticks_at: list[FiniteFloat] | None = Field(default=None, max_length=200)
    y_ticks_at: list[FiniteFloat] | None = Field(default=None, max_length=200)
    y2_ticks_at: list[FiniteFloat] | None = Field(default=None, max_length=200)
    # Y2's levels (item 54): the curves on the second Y axis, not those of Y3 and further axes.
    y2_cat: CatAxis | None = None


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
    return "" if (kind.is_datetime or kind.is_clock) and unit == "s" else unit


def _axis_kind(ds: DataStruct, own: Sequence[int | str], time: XTime | None) -> XAxisKind:
    """What one Y axis holds, from the channels ``own`` it draws: a date or time-of-day axis when
    every curve is a column of one kind, else a number line. ``time`` (kind and pattern from the
    worksheet's column format) wins; without it the importers' flags decide, as for X. A mix of
    kinds, or of dates and numbers, is a plain axis."""
    cols = [
        k for k in own if isinstance(k, int) and not isinstance(k, bool) and 0 <= k < ds.n_channels
    ]
    if not own or len(cols) != len(own):
        return XAxisKind()
    given = time.model_dump() if time else None
    kinds = {x_time_kind(ds.metadata, k, ds.labels, given) for k in cols}
    kind = kinds.pop() if len(kinds) == 1 else None
    if kind not in ("date", "time"):
        return XAxisKind()
    values = [float(v) for k in cols for v in ds.values[:, k]]
    pattern = time.pattern if time and is_known_pattern(kind, time.pattern) else ""
    return XAxisKind(
        kind == "date", None, kind == "time", kind == "date" and is_date_only(values), pattern
    )


def resolve_y_axis(
    ds: DataStruct,
    y_keys: Sequence[int | str] | None,
    y2_keys: Sequence[int | str] | None,
    y_time: XTime | None,
    other_keys: Sequence[int | str] = (),
) -> XAxisKind:
    """What the LEFT Y axis holds: the curves on it are ``y_keys`` but the ``y2_keys`` ones and the
    ``other_keys`` (those on Y3+ axes)."""
    gone = set(y2_keys or []) | set(other_keys)
    return _axis_kind(ds, [k for k in (y_keys or []) if k not in gone], y_time)


class SecondaryAxes(NamedTuple):
    """Y2 and each Y3+ axis (in ``y_axes`` order) as ``XAxisKind``: a plain axis unless it is a date
    or time-of-day axis."""

    y2: XAxisKind = XAxisKind()
    extra: tuple[XAxisKind, ...] = ()


def _extra_kind(ds: DataStruct, axis: Any) -> XAxisKind:
    """One Y3+ axis (a ``y_axes`` entry): ``_axis_kind``, or its levels when it has ``cat``."""
    kind = _axis_kind(ds, list(axis.keys), axis.time)
    if axis.cat:
        kind = kind._replace(
            categories=axis.cat.labels, cat_base=0, is_datetime=False, is_clock=False
        )
    return kind


def resolve_secondary_axes(ds: DataStruct, req: Any) -> SecondaryAxes:
    """Y2 (the ``y2_keys`` not on a Y3+ axis) and each Y3+ axis of the figure request ``req``, read
    like the left Y: all one date or time kind, from the request's own ``time`` else the flags."""
    taken = {k for a in req.y_axes or [] for k in a.keys}
    y2 = [k for k in req.y2_keys or [] if k not in taken]
    y2_kind = _axis_kind(ds, y2, req.y2_time)
    if req.y2_cat:  # a picked or text Y2: its levels label positions 0.. (calc.axis_levels)
        y2_kind = y2_kind._replace(
            categories=req.y2_cat.labels, cat_base=0, is_datetime=False, is_clock=False
        )
    return SecondaryAxes(y2_kind, tuple(_extra_kind(ds, a) for a in req.y_axes or []))


def resolve_axes(ds: DataStruct, req: Any) -> tuple[XAxisKind, XAxisKind, SecondaryAxes]:
    """The X and the left Y axis kinds of the figure request ``req`` (an ``XTimeFields`` with the
    plotted columns), and Y2 / Y3+ (``resolve_secondary_axes``)."""
    x, y = (
        resolve_x_axis(ds, req.x_key, req.x_time),
        resolve_y_axis(
            ds, req.y_keys, req.y2_keys, req.y_time, [k for a in req.y_axes or [] for k in a.keys]
        ),
    )
    if req.x_cat:  # a picked or text X: its levels label positions 0.. (calc.axis_levels)
        x = x._replace(categories=req.x_cat.labels, cat_base=0, is_datetime=False, is_clock=False)
    if req.y_cat:
        y = y._replace(categories=req.y_cat.labels, cat_base=0, is_datetime=False, is_clock=False)
    return x, y, resolve_secondary_axes(ds, req)


def map_cats(
    x: Any, series: list[tuple[str, Any]], y2_mask: Sequence[bool], req: Any
) -> tuple[Any, list[tuple[str, Any]]]:
    """``x`` and the left-axis ``series`` with the request's category axes (``x_cat``, ``y_cat``)
    mapped to level positions (the Y3+ axes' ``cat`` too)."""
    keys = list(req.y_keys) if req.y_keys is not None else []
    extra = (
        [([k in a.keys for k in keys], a.cat.model_dump() if a.cat else None) for a in req.y_axes]
        if req.y_axes and len(keys) == len(series)
        else []
    )
    return apply_levels(
        x,
        series,
        y2_mask,
        req.x_cat.model_dump() if req.x_cat else None,
        req.y_cat.model_dump() if req.y_cat else None,
        req.y2_cat.model_dump() if req.y2_cat else None,
        extra,
    )
