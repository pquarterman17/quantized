"""The look of the boxes of a box plot on the statplot request (plan item 53): one resolved wire
object per plotted group (``frontend/src/lib/boxLook.ts``'s ``BoxLookWire``) and the axis span.
A wrong style, shape, colour or size is a 422 here, never a silent default."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field

__all__ = [
    "BoxLayoutFields",
    "BoxLookFields",
    "ConnectFields",
    "CurveFields",
    "ViolinLookFields",
    "MarkFields",
    "box_layout_wire",
]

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
    # Origin's own size: drawn times the page scale (`calc.figure_page_scale`, F-887)
    origin_pt: bool = False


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
    cap_width: float | None = Field(default=None, gt=0.0, le=10.0, allow_inf_nan=False)
    # the widths above that are still Origin's, drawn times the page scale (F-887)
    origin_sized: list[Literal["edge_width", "median_width", "whisker_width", "cap_width"]] = Field(
        default=[], max_length=4
    )
    cap: float = Field(ge=0.0, le=100.0, allow_inf_nan=False)
    width: float = Field(gt=0.0, le=1.0, allow_inf_nan=False)
    outliers: MarkFields | None = None
    mean: MarkFields | None = None
    median_mark: MarkFields | None = None
    percentiles: list[PercentileMark] = Field(default=[], max_length=4)
    points: PointsFields | None = None


class ViolinLookFields(BaseModel):
    """One violin's look (``frontend/src/lib/statModeLookWire.ts``): body colours, width in slot
    units, what stands inside it (``inner``) and the mean marker."""

    fill: str = Hex
    fill_alpha: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    edge: str = Hex
    edge_width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    width: float = Field(gt=0.0, le=1.0, allow_inf_nan=False)
    inner: Literal["box", "none", "median", "quartiles", "both"]
    inner_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    inner_width: float | None = Field(default=None, gt=0.0, le=10.0, allow_inf_nan=False)
    mean: MarkFields | None = None


class PointAtFields(BaseModel):
    """Where the points of a "points" line stand, per plotted group: the box's half width in slot
    units, ``over`` / ``left`` / ``right``, the jitter, and the label that seeds it."""

    half: list[float] = Field(max_length=200)
    where: list[Literal["over", "left", "right"]] = Field(max_length=200)
    jitter: list[float] = Field(max_length=200)
    labels: list[str] = Field(max_length=200)


class ConnectFields(BaseModel):
    """The connect line over the plotted groups: what it joins, and where it starts a new line
    (``breaks`` is parallel to the plotted groups)."""

    what: Literal["mean", "median", "percentile", "points"]
    p: float = Field(default=50.0, ge=0.0, le=100.0, allow_inf_nan=False)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    dash: list[float] | None = Field(default=None, min_length=1, max_length=16)
    breaks: list[bool] = Field(max_length=200)
    at: PointAtFields | None = None


class CurveFields(BaseModel):
    """The curve beside one box: normal or kernel, colours, width, the box's half width."""

    kind: Literal["normal", "kernel"]
    color: str = Hex
    fill: str = Hex
    fill_alpha: float = Field(ge=0.0, le=1.0, allow_inf_nan=False)
    width: float = Field(gt=0.0, le=10.0, allow_inf_nan=False)
    half: float = Field(gt=0.0, le=1.0, allow_inf_nan=False)


class BoxLayoutFields(BaseModel):
    """``looks`` and ``curves`` are parallel to the plotted groups (``None``: a box with no look or
    curve); ``connect`` the connect line; ``span``: the axis runs 0.5 .. 0.5 + span (absent: the
    number of slots)."""

    looks: list[BoxLookFields | None] = Field(default=[], max_length=200)
    curves: list[CurveFields | None] = Field(default=[], max_length=200)
    connect: ConnectFields | None = None
    # S30-S32, S35: the violins' looks and kernel bandwidth, the strip groups' points looks
    violins: list[ViolinLookFields | None] = Field(default=[], max_length=200)
    strips: list[PointsFields | None] = Field(default=[], max_length=200)
    bandwidth: Literal["scott", "silverman"] | Annotated[
        float, Field(ge=0.001, le=100.0, allow_inf_nan=False)
    ] | None = None
    span: float | None = Field(default=None, gt=0.0, le=2000.0, allow_inf_nan=False)


def box_layout_wire(layout: BoxLayoutFields | None) -> dict[str, Any] | None:
    """``render_statplot_figure``'s ``box_layout``, or None."""
    if layout is None:
        return None
    return {
        "looks": [look.model_dump() if look else None for look in layout.looks],
        "curves": [c.model_dump() if c else None for c in layout.curves],
        "connect": layout.connect.model_dump() if layout.connect else None,
        "violins": [v.model_dump() if v else None for v in layout.violins],
        "strips": [p.model_dump() if p else None for p in layout.strips],
        "bandwidth": layout.bandwidth,
        "span": layout.span,
    }
