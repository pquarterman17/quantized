"""Request model of an imported Origin heat-map page's look in the map export
(``calc.figure_map_page``): axis ends, tick increments, colour scale and notes."""

from __future__ import annotations

from typing import Annotated

from pydantic import BaseModel, Field

__all__ = ["MapPageStyle"]

_MAX_NOTES = 5000
_MAX_COLORS = 1100
_MAX_LEVELS = 200

Hex = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class MapPageNote(BaseModel):
    """A text object of the page: the box's top-left corner at a data position."""

    x: float = Field(allow_inf_nan=False)
    y: float = Field(allow_inf_nan=False)
    text: str = Field(max_length=200)


class MapPageStyle(BaseModel):
    """What the page decided about the picture (``frontend/src/lib/mapPageView.ts``)."""

    # left, right, bottom, top; bottom > top is a reversed axis
    frame: list[float] | None = Field(default=None, min_length=4, max_length=4)
    x_step: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    y_step: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    palette: list[Hex] | None = Field(default=None, min_length=2, max_length=_MAX_COLORS)
    # a banded scale: its len(palette) + 1 rising levels, in the exported grid's units
    band_levels: list[float] | None = Field(default=None, min_length=2, max_length=_MAX_COLORS + 1)
    # the isolines drawn over the cells (the canvas' contour overlay), in the exported grid's units
    contour_levels: list[float] | None = Field(default=None, max_length=_MAX_LEVELS)
    notes: list[MapPageNote] = Field(default=[], max_length=_MAX_NOTES)
