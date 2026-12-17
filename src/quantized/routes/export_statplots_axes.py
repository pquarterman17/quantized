"""The page's axis settings on the statistics figure requests (``calc.figure_stat_axes``).

Both ``POST /api/export/statplot-figure`` and ``/categorical-figure`` take ``stat_axes``: the
object the canvas painters read (``lib/statAxisView.statAxisView``, stamped on the draws), posted
verbatim, so the screen and the figure share one description of the range, step, minor ticks,
number format, grid, titles and sizes. ``text_fonts_of`` hands it to
``calc.figure_text_fonts.style_figure`` (the one call every statistics render makes before its
layout). Absent = nothing set, the figure as it always was.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from quantized.routes.export_figures_schema import GridDash
from quantized.routes.export_statplots_inset import StatInsetFields

__all__ = ["StatAxes", "StatAxesFields", "StatInsetAxesFields", "StatNotes"]


class _Fmt(BaseModel):
    mode: Literal["fixed", "sci", "eng", "auto"] = "auto"
    digits: int = Field(default=2, ge=0, le=10)
    prefix: str = Field(default="", max_length=12)
    suffix: str = Field(default="", max_length=12)


class _Grid(BaseModel):
    major: bool = False
    minor: bool = False
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    dash: GridDash | None = None


class _Side(BaseModel):
    lim: tuple[float | None, float | None] | None = None
    reversed: bool = False
    scale: Literal["linear", "log", "ln", "log2"] = "linear"
    step: float | None = Field(default=None, gt=0)
    minor: int = Field(default=0, ge=0, le=20)
    fmt: _Fmt | None = None
    title: str = Field(default="", max_length=300)
    blank: bool = False  # the page proves the title hidden: no caption
    titleStyle: str = Field(default="", max_length=20)
    grid: _Grid | None = None
    # The axis as the canvas drew it: its span (low end first) and its major tick values.
    domain: tuple[float, float] | None = None
    ticks: list[float] | None = Field(default=None, max_length=400)


class _BandCell(BaseModel):
    text: str = Field(max_length=200)
    x0: float = Field(ge=0, le=1)  # fractions of the axes' width
    x1: float = Field(ge=0, le=1)


class _Band(BaseModel):
    """An Origin page's header band over the frame (``calc.figure_stat_band``, F-1480)."""

    cells: list[_BandCell] = Field(max_length=200)
    fill: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    em: float = Field(ge=0.5, le=4)  # its height, in em of the tick-label font


class StatAxes(BaseModel):
    x: _Side = Field(default_factory=_Side)
    y: _Side = Field(default_factory=_Side)
    frame: Literal[False] | list[Literal["bottom", "top", "left", "right"]] | None = None
    tickPx: float | None = Field(default=None, gt=0, le=200)
    titlePx: float | None = Field(default=None, gt=0, le=200)
    band: _Band | None = None


class StatNotes(BaseModel):
    """The plot's notes and shapes in the axes' own units, as the line figures carry them."""

    annotations: list[dict[str, Any]] = Field(default_factory=list, max_length=500)
    shapes: list[dict[str, Any]] = Field(default_factory=list, max_length=500)


class StatAxesFields(BaseModel):
    stat_axes: StatAxes | None = Field(
        default=None,
        description="The page's axis settings as the statistics canvas draws them.",
    )
    stat_notes: StatNotes | None = Field(
        default=None,
        description="The plot's notes and shapes, resolved to the axes' units as drawn.",
    )


class StatInsetAxesFields(StatInsetFields, StatAxesFields):
    """The inset field and the axis settings both statistics requests carry."""
