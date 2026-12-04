"""The look of the boxes of a box plot on the statplot request (plan item 53): one resolved wire
object per plotted group (``frontend/src/lib/boxLook.ts``'s ``BoxLookWire``) and the axis span.
A wrong style, shape, colour or size is a 422 here, never a silent default."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

__all__ = ["BoxLayoutFields", "BoxLookFields", "MarkFields", "box_layout_wire"]

Hex = Field(pattern=r"^#[0-9a-fA-F]{6}$")
Shape = Literal[
    "circle",
    "square",
    "triangle",
    "downtriangle",
    "diamond",
    "plus",
    "cross",
    "star",
    "hbar",
    "vbar",
    "lefttriangle",
    "righttriangle",
    "hexagon",
    "pentagon",
    "fivestar",
]


class MarkFields(BaseModel):
    """One symbol: shape, size in points, fill (``None``: open) and edge colour."""

    shape: Shape
    size: float = Field(ge=1.0, le=30.0, allow_inf_nan=False)
    fill: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    edge: str = Hex


class PercentileMark(MarkFields):
    p: float | Literal["min", "max"]


class PointsFields(BaseModel):
    """The raw points' own look: where they stand, jitter, symbol, size, colour, opacity."""

    where: Literal["over", "left", "right"]
    jitter: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    size: float = Field(ge=1.0, le=20.0, allow_inf_nan=False)
    shape: Shape
    fill: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    edge: str = Hex
    opacity: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)


class BoxLookFields(BaseModel):
    style: Literal["box", "ibeam", "diamond", "notched"]
    fill: str = Hex
    fill_alpha: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    edge: str = Hex
    edge_width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    median: str = Hex
    median_width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    whisker: str = Hex
    whisker_width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    whisker_dash: list[float] | None = Field(default=None, min_length=1, max_length=16)
    cap: float = Field(ge=0.0, le=100.0, allow_inf_nan=False)
    width: float = Field(gt=0.0, le=1.0, allow_inf_nan=False)
    outliers: MarkFields | None = None
    mean: MarkFields | None = None
    median_mark: MarkFields | None = None
    percentiles: list[PercentileMark] = Field(default=[], max_length=4)
    points: PointsFields | None = None


class BoxLayoutFields(BaseModel):
    """``looks`` is parallel to the plotted groups (``None``: a box with no look); ``span``: the
    axis runs 0.5 .. 0.5 + span (absent: the number of slots)."""

    looks: list[BoxLookFields | None] = Field(default=[], max_length=200)
    span: float | None = Field(default=None, gt=0.0, le=2000.0, allow_inf_nan=False)


def box_layout_wire(layout: BoxLayoutFields | None) -> dict[str, Any] | None:
    """``render_statplot_figure``'s ``box_layout``, or None."""
    if layout is None:
        return None
    return {
        "looks": [look.model_dump() if look else None for look in layout.looks],
        "span": layout.span,
    }
