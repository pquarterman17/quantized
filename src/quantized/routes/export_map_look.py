"""The 2-D map's look in the export request (``calc.figure_map_look``): the user's own colour
stops, colours under / over the range and for missing cells, the centre value of a diverging
palette and the colour bar's side, size, title, ticks and text. Every field is optional; a
request without ``look`` renders as before. The canvas draws the same settings
(``frontend/src/lib/mapLook.ts``); ``tests/fixtures/wire/map_look.json`` pins both ends."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

_HEX = r"^#[0-9a-fA-F]{6}$"


class MapLookStop(BaseModel):
    at: float = Field(ge=0, le=1, allow_inf_nan=False)
    color: str = Field(pattern=_HEX)


class MapBarStyle(BaseModel):
    show: bool = True
    side: Literal["right", "left", "top", "bottom"] = "right"
    # thickness, in percent of the bar's length; length, in percent of the plot's side along it
    width: float = Field(default=5.0, ge=1, le=50, allow_inf_nan=False)
    length: float = Field(default=100.0, ge=10, le=100, allow_inf_nan=False)
    title: str | None = Field(default=None, max_length=200)
    step: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    digits: int | None = Field(default=None, ge=0, le=8)
    format: Literal["general", "fixed", "scientific"] | None = None
    size_pt: float | None = Field(default=None, gt=0, le=150, allow_inf_nan=False)
    bold: bool = False
    italic: bool = False


class MapLookContour(BaseModel):
    """The resolved contours of the map (kind, every level with its tier, the line style, the label
    texts): the canvas draws the same list (``frontend/src/lib/mapLookContour.ts``)."""

    kind: Literal["heatLines", "filled", "filledLines", "lines"]
    levels: list[float] = Field(max_length=400)
    # 0 minor, 1 major, 2 thick (every n-th major), one per level
    tiers: list[int] = Field(max_length=400)
    colour: str | None = Field(default=None, pattern=_HEX)
    palette: bool = False
    width: float = Field(default=1.0, gt=0, le=12, allow_inf_nan=False)
    # the dash of each line in points (None = solid), one per level
    dashes: list[list[float] | None] | None = Field(default=None, max_length=400)
    alpha: float = Field(default=1.0, gt=0, le=1, allow_inf_nan=False)
    # the filled kinds: band edges (the data's extremes included) and the banded colour bar's ticks
    fill_levels: list[float] | None = Field(default=None, max_length=402)
    bar_ticks: list[float] | None = Field(default=None, max_length=400)
    bar_tick_text: list[str] | None = Field(default=None, max_length=400)
    label_text: list[str] | None = Field(default=None, max_length=400)
    label_size_pt: float | None = Field(default=None, gt=0, le=60, allow_inf_nan=False)
    label_colour: str | None = Field(default=None, pattern=_HEX)


class MapLookStyle(BaseModel):
    stops: list[MapLookStop] | None = Field(default=None, min_length=2, max_length=128)
    under: str | None = Field(default=None, pattern=_HEX)
    over: str | None = Field(default=None, pattern=_HEX)
    bad: str | None = Field(default=None, pattern=_HEX)
    centre: float | None = Field(default=None, allow_inf_nan=False)
    bar: MapBarStyle | None = None
    contour: MapLookContour | None = None
