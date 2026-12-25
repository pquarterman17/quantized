"""``FigureRequest``'s axis-title wire fields (Format + drag, screen == export).

The canvas draws each axis title with its right-click Format choices
(``PlotView.axisLabelStyles``: size, bold, italic) at its dragged offset
(``PlotView.axisLabelOffsets``); these two fields carry both, and
:func:`request_overrides` folds them into the override bag as the one
``axis_titles`` map ``calc.figure_axis_titles`` applies (the flat figure, its
secondary axis, and a page panel). A faceted request never sends them: the
Stage's facet grid draws neither. A broken-x figure ignores them, as its
canvas panels do (``calc.figure_break``). Split out of ``export_figures.py``
for its 500-line ceiling, as a mixin like ``ExcludedRowsFields``.
"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from quantized.calc.figure_legend_order import with_waterfall_legend

__all__ = [
    "AxisLabelStyle",
    "AxisTitleFields",
    "LegendBoxLook",
    "MoreLegendWire",
    "TextFontFields",
    "TextFontStyle",
    "request_overrides",
    "text_fonts_of",
]

TextPart = Literal["legend", "title"]

AxisKey = Literal["x", "y", "y2"]
StyleKey = Literal["x", "y", "y2", "top"]  # `top`: the top X axis' title

_HEX = r"^#[0-9a-fA-F]{6}$"


class AxisLabelStyle(BaseModel):
    """One axis title's Format choices; an absent field keeps the preset's."""

    size: float | None = Field(
        default=None,
        gt=0,
        le=200,
        description="Font size in points (the Stage sends canvas px x 0.75, as for an annotation).",
    )
    bold: bool | None = None
    italic: bool | None = None
    family: str | None = Field(
        default=None,
        pattern=r"^[\w .,()+-]{1,64}$",
        description="Font family name (the export's font list); absent keeps the preset's.",
    )
    color: str | None = Field(
        default=None,
        pattern=r"^#[0-9a-fA-F]{6}$",
        description="Title colour `#rrggbb`; absent keeps the axis ink.",
    )
    rotation: float | None = Field(
        default=None,
        ge=-360,
        le=360,
        description="An axis title's angle in degrees counter-clockwise (0 flat, 90 reads upward); "
        "absent keeps the axis' own.",
    )
    rich: str | None = Field(
        default=None,
        min_length=1,
        max_length=600,
        description="An axis title's text with colour / size / font / underline span tags "
        "(`calc.rich_spans`), beside the plain label; used only while it is the same text.",
    )
    hidden: bool | None = Field(
        default=None,
        description="An axis title that is not shown: no text, its room goes to the plot.",
    )
    align: Literal["left", "right"] | None = Field(
        default=None,
        description="The plot title's alignment over the axes (absent: centred).",
    )
    offset: tuple[float, float] | None = Field(
        default=None,
        description="The plot title's dragged offset `[dx, dy]`, screen px as points (y DOWN).",
    )


class LegendBoxLook(BaseModel):
    """The look of one legend box (``calc.figure_legend_look``): text family and colour, frame,
    background, columns, swatch length and row gap in ems. Absent = the preset's."""

    family: str | None = Field(default=None, min_length=1, max_length=120)
    color: str | None = Field(default=None, pattern=_HEX)
    frame_color: str | None = Field(default=None, pattern=_HEX)
    frame_width: float | None = Field(default=None, ge=0, le=20, description="Points.")
    bg: str | None = Field(
        default=None,
        pattern=r"^(#[0-9a-fA-F]{6}|axes)$",
        description="A #rrggbb colour, or `axes`: the plot's own background.",
    )
    bg_alpha: float | None = Field(default=None, ge=0, le=1)
    bg_auto: bool | None = Field(
        default=None,
        description="`bg` is the app's default face, not the user's: the export may fit it.",
    )
    columns: int | None = Field(default=None, ge=1, le=6)
    one_row: bool | None = None
    by_row: bool | None = Field(
        default=None, description="Columns read row by row, as an imported Origin legend's."
    )
    swatch_len: float | None = Field(
        default=None, ge=0.5, le=10, description="Ems of the legend font."
    )
    row_gap: float | None = Field(default=None, ge=0, le=3, description="Ems of the legend font.")


class MoreLegendWire(LegendBoxLook):
    """A legend after the first (``calc.figure_legend_more``): its place as axes fractions (x right,
    y DOWN), its title, and the series it lists as positions in the request's series list."""

    at: tuple[float, float]
    title: str | None = Field(default=None, max_length=200)
    rows: list[int] = Field(min_length=1, max_length=500)


class TextFontStyle(AxisLabelStyle, LegendBoxLook):
    """A legend or plot-title font: size / bold / italic, and for the LEGEND its own look, the rows
    listed (display slots, in order), the slots left out, and the legends after the first. Absent =
    the preset's."""

    rows: list[int] | None = Field(default=None, max_length=500)
    hide: list[int] | None = Field(default=None, max_length=500)
    more: list[MoreLegendWire] | None = Field(default=None, max_length=6)
    row_rich: dict[str, str] | None = Field(
        default=None,
        max_length=500,
        description="The first legend's row texts with colour / size / font / underline span tags "
        "(`calc.figure_legend_rich`), by position in the series list; a source is used only "
        "while it is that row's text.",
    )


class TextFontFields(BaseModel):
    """The legend / plot-title font field alone, mixed into the statistics figure requests (their
    facet grids draw a title per panel and a legend, and no axis-title Format)."""

    text_fonts: dict[TextPart, TextFontStyle] | None = Field(
        default=None,
        description=(
            "The legend and plot title font (size in points / bold / italic), as the canvas "
            "draws it (`PlotView.legendFont` / `titleFont`)."
        ),
    )


class AxisTitleFields(TextFontFields):
    """The axis-title fields (and the legend / plot-title fonts), mixed into ``FigureRequest``."""

    axis_label_styles: dict[StyleKey, AxisLabelStyle] | None = Field(
        default=None,
        description="Per-axis title Format (size / bold / italic), as the canvas draws it.",
    )
    axis_label_offsets: dict[AxisKey, tuple[float, float]] | None = Field(
        default=None,
        description=(
            "Per-axis dragged title offset `[dx, dy]` in screen CSS px (x right, y DOWN), "
            "read as points like every other screen-px size on this request."
        ),
    )


def request_overrides(req: Any) -> dict[str, Any] | None:
    """The override bag ``req`` renders with: ``req.overrides`` with the
    axis-title fields folded in as ``axis_titles`` (``calc.figure_axis_titles``'
    shape), plus the waterfall's legend row order when the request staggers
    its series (``calc.figure_legend_order`` -- the screen lists the top trace
    first, so the export must). ``req.overrides`` itself when the request sets
    none of them."""
    keys = getattr(req, "y_keys", None)
    return with_waterfall_legend(
        _axis_title_overrides(req), _staggering_offsets(req), len(keys) if keys else None
    )


def _staggering_offsets(req: Any) -> list[float] | None:
    """``req.waterfall_slots`` (a decade waterfall), else ``req.waterfall_offsets``, when the
    flat resolve path applies them (``export_figures._figure_series``), else ``None``: a
    ``group_col`` split and an active encoding re-split the rows into synthetic series and never
    stagger them, so their legends keep draw order."""
    encoding = getattr(req, "encoding", None)
    if getattr(req, "group_col", None) is not None or (encoding is not None and encoding.active()):
        return None
    slots: list[int] | None = getattr(req, "waterfall_slots", None)
    if slots:  # a decade waterfall: the heights are factors, the slots say who is above whom
        return [float(s) for s in slots]
    offsets: list[float] | None = getattr(req, "waterfall_offsets", None)
    return offsets


def text_fonts_of(req: Any) -> dict[str, Any] | None:
    """``req.text_fonts`` as the plain ``{"legend": {...}, "title": {...}}`` map
    ``calc.figure_text_fonts`` reads, or ``None`` when the request names none."""
    fonts: dict[str, TextFontStyle] = req.text_fonts or {}
    out: dict[str, Any] = {k: v.model_dump(exclude_none=True) for k, v in fonts.items()}
    axes = getattr(req, "stat_axes", None)  # the statistics requests only
    if axes is not None:
        out["axes"] = axes.model_dump()
    notes = getattr(req, "stat_notes", None)
    if notes is not None:
        out["notes"] = notes.model_dump()
    return out or None


def facet_overrides(req: Any) -> dict[str, Any] | None:
    """``req.overrides`` with the legend / plot-title fonts folded in as ``text_fonts`` and the
    axis titles' LOOK (family, colour, size, bold, italic, angle, hidden) as ``axis_titles``: the
    facet grid draws one shared title per axis and has no drag, so no offset rides here."""
    fonts: dict[str, TextFontStyle] = req.text_fonts or {}
    styles: dict[str, AxisLabelStyle] = req.axis_label_styles or {}
    base: dict[str, Any] | None = req.overrides
    extra: dict[str, Any] = {}
    if fonts:
        extra["text_fonts"] = {k: v.model_dump(exclude_none=True) for k, v in fonts.items()}
    looks = {k: v.model_dump(exclude_none=True) for k, v in styles.items() if k in ("x", "y")}
    if looks:
        extra["axis_titles"] = looks
    return {**(base or {}), **extra} if extra else base


def _axis_title_overrides(req: Any) -> dict[str, Any] | None:
    """``req.overrides`` with the axis-title fields folded in as
    ``axis_titles``; ``req.overrides`` itself when the request sets neither."""
    styles: dict[str, AxisLabelStyle] = req.axis_label_styles or {}
    offsets: dict[str, tuple[float, float]] = req.axis_label_offsets or {}
    base = facet_overrides(req)  # the legend / plot-title fonts ride the same bag
    if not styles and not offsets:
        return base
    titles: dict[str, dict[str, Any]] = {}
    for key in ("x", "y", "y2", "top"):
        entry: dict[str, Any] = {}
        if key in styles:
            entry.update(styles[key].model_dump(exclude_none=True))
        if key in offsets:
            entry["offset"] = [float(offsets[key][0]), float(offsets[key][1])]
        if entry:
            titles[key] = entry
    return {**(base or {}), "axis_titles": titles}
