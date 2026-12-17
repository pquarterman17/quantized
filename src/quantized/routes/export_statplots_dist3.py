"""Request models for the half / split violin, paired, lollipop and stacked
histogram options of ``POST /api/export/statplot-figure`` (split from
``export_statplots.py``, which sits at its 500-line ceiling)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, model_validator

from quantized.calc.axis_break_math import MAX_AXIS_BREAKS, normalize_breaks
from quantized.calc.figure_qq import QQ_KINDS
from quantized.calc.statplots_breaks import breaks_apply, x_break_refusal
from quantized.calc.statplots_log import log_value_axis
from quantized.calc.statplots_ridge_style import ridge_palette
from quantized.heavy_import import heavy_imports
from quantized.routes.export_figures_axis_titles import TextFontFields
from quantized.routes.export_statplots_dist2 import RidgeColor, RidgeLook
from quantized.routes.statplots_hist_models import HistOptionFields

__all__ = [
    "FACET_KINDS", "LISTED_KINDS", "Dist3Options", "StatXBreakFields", "check_dist_options",
    "check_hist_breaks", "render_facets",
]


class StatXBreakFields(TextFontFields):
    """The statistics figure requests' refused X breaks: a statistics plot draws none (the Axis
    dialog's X rows break the line plot as panels), so a request that names some is a 422 with the
    reason the controls give (``calc.statplots_breaks.x_break_refusal``)."""

    x_breaks: list[tuple[float, float]] = Field(default_factory=list, max_length=MAX_AXIS_BREAKS)

    def x_break_detail(self, kind: str) -> str | None:
        return x_break_refusal(kind) if self.x_breaks else None


def _checked_breaks(raw: list[tuple[float, float]]) -> list[tuple[float, float]]:
    """The value-axis breaks as given when each is a finite ``lo < hi`` pair and the list is
    sorted, non-overlapping and short enough; never repaired (the screen sends valid ones)."""
    if normalize_breaks([list(b) for b in raw]) != [tuple(b) for b in raw]:
        raise ValueError(
            f"breaks must be sorted, non-overlapping [lo, hi] pairs with lo < hi, "
            f"at most {MAX_AXIS_BREAKS}"
        )
    return raw


class SideViolinOptions(BaseModel):
    """``kind="sideviolin"``: per group its axis position (``slots``) and side;
    ``slot_labels`` name the positions and ``levels`` the left / right level of a
    split (``calc.statplots_sideviolin``); ``marks`` adds each violin's median and / or
    quartile segments (``calc.statplots_vmarks``)."""

    type: Literal["sideviolin"]
    style: Literal["half", "split"] = "half"
    slots: list[int] = Field(max_length=512)
    sides: list[Literal["left", "right"]] = Field(max_length=512)
    slot_labels: list[str] = Field(default_factory=list, max_length=512)
    levels: list[str] = Field(default_factory=list, max_length=2)
    bw: Literal["scott", "silverman"] | float = "scott"
    marks: Literal["none", "median", "quartiles", "both"] = "none"
    mean: bool = False  # a mean marker on each violin
    legend: bool = True  # the split's level legend; off follows PlotView.showLegend
    rain: bool = False  # the raw points beside a half violin (a raincloud)
    # Elided stretches of the value (Y) axis (``calc.statplots_breaks``).
    breaks: list[tuple[float, float]] = Field(default_factory=list, max_length=MAX_AXIS_BREAKS)

    @model_validator(mode="after")
    def _breaks_valid(self) -> SideViolinOptions:
        _checked_breaks(self.breaks)
        return self

    @model_validator(mode="after")
    def _rain_needs_a_half(self) -> SideViolinOptions:
        if self.rain and self.style != "half":
            raise ValueError("rain points are drawn beside a half violin, not a split one")
        return self


class PairedMark(BaseModel):
    """One column's marker of an imported dots-plus-a-line-per-row page (``lib/statPairedLook``)."""

    shape: Literal["circle", "square", "triangle", "downtriangle", "diamond"]
    rel: float = Field(gt=0.0, lt=0.2, allow_inf_nan=False)  # diameter / plot width
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")


class PairedLineLook(BaseModel):
    color: str = Field(pattern=r"^#[0-9a-fA-F]{6}$")
    rel: float = Field(gt=0.0, lt=0.2, allow_inf_nan=False)  # width / plot width


class PairedLook(BaseModel):
    """The imported look of the paired plot (F-1236): per-column markers, the connecting line, the
    legend key (one name per column) and no X tick labels. Absent = the plot as drawn before."""

    marks: list[PairedMark] = Field(min_length=2, max_length=64)
    line: PairedLineLook | None = None
    key: list[Annotated[str, Field(max_length=80)]] | None = None
    no_x_labels: bool = False

    @model_validator(mode="after")
    def _key_per_column(self) -> PairedLook:
        if self.key is not None and len(self.key) != len(self.marks):
            raise ValueError("the key names one column per marker")
        return self


class PairedOptions(BaseModel):
    """``kind="paired"`` (``data = [before, after]``, or three or more columns joined by one
    line per subject): ``ci`` adds each column's mean and 95 % CI;
    ``direction`` colours each subject's line up / down / same, with ``direction_colors`` (one
    per direction, the client's theme tokens as hex) and a legend row each."""

    type: Literal["paired"]
    ci: bool = False
    direction: bool = False
    direction_colors: list[str] = Field(default_factory=list, max_length=3)
    # Absolute "no change" tolerance of the direction (0 = exact equality).
    tol: float = Field(default=0.0, ge=0.0, allow_inf_nan=False)
    legend: bool = True  # the direction legend; off follows PlotView.showLegend
    lines: bool = True  # the subject lines (the paired plot's look); off draws none, and no legend
    line_width: float | None = Field(default=None, gt=0.0, le=10.0, allow_inf_nan=False)
    pair_look: PairedLook | None = None  # an imported dots-and-lines page's markers, line, key
    breaks: list[tuple[float, float]] = Field(default_factory=list, max_length=MAX_AXIS_BREAKS)

    @model_validator(mode="after")
    def _breaks_valid(self) -> PairedOptions:
        _checked_breaks(self.breaks)
        return self


class LollipopOptions(BaseModel):
    """``kind="lollipop"``: the statistic per group, the display order and whether the
    categories run down the Y axis (a dot chart)."""

    type: Literal["lollipop"]
    stat: Literal["mean", "median"] = "mean"
    sort: Literal["none", "asc", "desc"] = "none"
    horizontal: bool = False
    whisker: Literal["none", "sd", "sem", "ci"] = "none"  # spread of the mean (mean only)
    caps: bool = False  # a bar across each whisker end (needs a whisker)
    legend: bool = True  # the whisker's legend; off follows PlotView.showLegend
    breaks: list[tuple[float, float]] = Field(default_factory=list, max_length=MAX_AXIS_BREAKS)

    @model_validator(mode="after")
    def _whisker_needs_the_mean(self) -> LollipopOptions:
        _checked_breaks(self.breaks)
        if self.breaks and not breaks_apply("lollipop", {"horizontal": self.horizontal}):
            raise ValueError("a break needs a numeric Y axis: not a horizontal lollipop")
        if self.whisker != "none" and self.stat != "mean":
            raise ValueError("whiskers are drawn for the mean only")
        if self.caps and self.whisker == "none":
            raise ValueError("caps need whiskers: pick SD, SEM or 95 % CI first")
        return self


QQDash = Literal[
    "solid", "dashed", "dotted", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"
]


class ParetoOptions(BaseModel):
    """``kind="pareto"``: ``labels`` is one category per row, ``data`` one value per row (empty
    when ``count``: the rows are counted); the table under the axis is opt-in."""

    type: Literal["pareto"]
    count: bool = True
    table: bool = False
    bar_color: str | None = Field(default=None, max_length=32)  # the canvas' seriesColor(0)
    line_color: str | None = Field(default=None, max_length=32)  # seriesColor(1)
    right_label: str = Field(default="Cumulative %", max_length=80)
    # Opt-in reference at this cumulative percent (`calc.statplots_pareto.cutoff_crossing`): dashed,
    # right axis to the cumulative line and down to the category axis. Absent = none drawn.
    cutoff: float | None = Field(default=None, gt=0.0, lt=100.0, allow_inf_nan=False)
    # Opt-in layout of Origin's older ParetoBin page (`calc.statplots_pareto`, F-920); the defaults
    # are the plain Pareto: sorted, the line on the right edges from 0, the right axis to 100.
    keep_order: bool = False
    centred: bool = False
    right_max: float = Field(default=100.0, ge=100.0, le=1000.0, allow_inf_nan=False)
    # Opt-in dash of the cumulative line (F-930); absent = a solid line
    line_dash: QQDash | None = None
    # The summed column is a text category (its values are level codes): refused with the reason,
    # the same one the screen gives (`lib/statPareto.paretoValueRefusal`). `value_label` names it.
    value_categorical: bool = False
    # A column name: the screen draws any length.
    value_label: str | None = Field(default=None, max_length=1000)
    # The data labels an imported Origin Pareto page carried on its bars (F-1470): the same
    # `{position, ratio, dx, dy, percent}` look and colour a statistics bar series takes
    # (`calc.figure_bar_value_origin.read_origin_look`); absent = no label.
    bar_value_origin: dict[str, Any] | None = None
    bar_value_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class QQOptions(BaseModel):
    """``kind="qq"``: which axis carries the sample, the reference line and the opt-in confidence
    band (``calc.statplots_qq``; the numbers come from the screen's own ``qq_plot``, so one
    predicate refuses a bad combination for both)."""

    type: Literal["qq"]
    orientation: Literal["theory", "data"] = "theory"  # "data": the sample on X
    line: Literal["ls", "quartile", "moment"] = "ls"
    band: Literal["order", "wald"] | None = None
    level: float = Field(default=0.95, allow_inf_nan=False)
    # the statistics box (``calc.figure_qq_stats``): which rows; empty = no box
    stats: list[Literal["mean", "sd", "n", "ad", "p"]] = Field(default_factory=list, max_length=5)
    # opt-in looks (``calc.figure_qq``): absent = the theme colour for the points, the muted ink for
    # the line and the band, a solid line and a dotted band
    point_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    line_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    band_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    line_dash: QQDash | None = None
    band_dash: QQDash | None = None
    # opt-in legend (F-932): the names of the points, the line and the two band edges; empty = none
    legend: list[str] = Field(default_factory=list, max_length=4)


class StackOptions(HistOptionFields):
    """``kind="histogram"``: stack the series of several columns on the shared bins (or set them
    side by side), and carry the opt-in fixed bins, bar height and cumulative line
    (``calc.statplots_hist_opts``)."""

    type: Literal["stack"]
    stack: bool = True
    percent: bool = False  # normalise each bin to 100 %
    side: bool = False  # the k series' bars side by side in each bin (needs ``stack=False``)
    legend: bool = True  # the series legend; off follows PlotView.showLegend
    # Elided stretches of the count axis of a histogram of several columns, stacked or not
    # (``calc.statplots_hist_breaks``); ``stack=False`` with breaks is the overlaid histogram's.
    breaks: list[tuple[float, float]] = Field(default_factory=list, max_length=MAX_AXIS_BREAKS)
    # The cumulative line of ONE series, in the canvas' seriesColor(1) (several take their own).
    cum_color: str | None = Field(default=None, max_length=32)

    @model_validator(mode="after")
    def _percent_needs_the_stack(self) -> StackOptions:
        _checked_breaks(self.breaks)
        if self.side and self.stack:
            raise ValueError("a histogram is stacked or side by side, not both")
        if self.cumulative and (self.stack or self.side or self.breaks):
            raise ValueError(
                "a cumulative line is not drawn on a stacked, side-by-side or broken histogram"
            )
        if self.percent and not self.stack:
            raise ValueError("a 100 % histogram is a stacked one")
        return self


class RidgePanelOptions(RidgeLook):
    """``kind="ridgeline"`` on a facet panel: the flat ridgeline's options
    (``RidgelineOptions``) carried by the panel, since a faceted plot's options ride its panels."""

    type: Literal["ridgeline"]
    overlap: float = Field(default=1.0, allow_inf_nan=False)
    bw: Literal["scott", "silverman"] | float = "scott"
    each: bool = False
    # The density scale shared by every panel of the grid: the tallest peak over all panels.
    d_max: float | None = Field(default=None, gt=0.0, allow_inf_nan=False)
    # Opt-in, as RidgelineOptions: palette entries replaced by index; a legend of the ridges.
    colors: list[RidgeColor | None] | None = Field(default=None, max_length=8)
    legend: bool = False

    @model_validator(mode="after")
    def _shared_scale_vs_each(self) -> RidgePanelOptions:
        if self.d_max is not None and self.each:
            raise ValueError("a shared scale and 'each to its peak' exclude each other")
        return self


Dist3Options = Annotated[
    SideViolinOptions | PairedOptions | LollipopOptions | ParetoOptions | StackOptions
    | RidgePanelOptions | QQOptions,
    Field(discriminator="type"),
]

Dist3Model = (
    SideViolinOptions | PairedOptions | LollipopOptions | ParetoOptions | StackOptions
    | RidgePanelOptions | QQOptions
)
_KIND = {"sideviolin": "sideviolin", "paired": "paired", "lollipop": "lollipop", "pareto": "pareto",
         "stack": "histogram", "ridgeline": "ridgeline", "qq": "qq"}
# Kinds whose ``data`` is a list of lists (one per group / column).
LISTED_KINDS = ("box", "violin", "strip", "cdf", "marginal", "ridgeline", "sideviolin", "paired",
                "lollipop")


def _kind_fits(option_type: str, kind: str) -> bool:
    """One predicate: the options of ``option_type`` belong to ``kind`` (a Q-Q's also to the
    ``probability`` kind, as ``calc.figure_statplots`` accepts them there)."""
    return kind in QQ_KINDS if option_type == "qq" else _KIND[option_type] == kind


def check_dist_options(
    kind: str,
    facets: Sequence[Any] | None,
    marginal: object,
    ridgeline: object,
    dist3: Dist3Model | None,
) -> str | None:
    """The 422 detail when the options contradict the kind or the layout, else None.

    A flat marginal or ridgeline carries its own options; both facet, as do the item 20
    variants: the options of
    each panel ride on that panel (``StatplotFacet.dist3``), not on the request."""
    if (marginal or ridgeline) and facets:
        return "the options of a faceted plot ride on each panel"
    if dist3 is not None and facets:
        return "the options of a faceted plot ride on each panel"
    if (marginal and kind != "marginal") or (ridgeline and kind != "ridgeline"):
        return "options do not match the plot kind"
    if dist3 is not None and not _kind_fits(dist3.type, kind):
        return "options do not match the plot kind"
    for f in facets or ():
        if kind == "marginal" and f.marginal is None:
            return f"panel {f.label!r} needs its marginal options"
        if kind != "marginal" and f.marginal is not None:
            return f"the options of panel {f.label!r} do not match the plot kind"
        if f.dist3 is not None and not _kind_fits(f.dist3.type, kind):
            return f"the options of panel {f.label!r} do not match the plot kind"
    return None


def check_hist_breaks(
    kind: str, data: Any, facets: Sequence[Any] | None, dist3: Dist3Model | None,
    fit: str | None = None,
) -> str | None:
    """The 422 detail when a histogram request asks for a Y break it cannot draw, else None: one
    predicate (``breaks_apply``) for the canvas stamp and this export. A histogram with a fit has
    a density axis; a faceted histogram draws each panel alone."""
    if kind != "histogram":
        return None
    if facets and any(getattr(f.dist3, "breaks", None) for f in facets):
        return "a break is not drawn on a facet grid"
    if dist3 is None or not getattr(dist3, "breaks", None):
        return None
    series = len(data) if data and isinstance(data[0], list) else 1
    if not breaks_apply("histogram", {"series": series, "fit": fit}):
        return "a break needs a count axis: not a histogram with a fit (its Y axis is a density)"
    return None


# The kinds a faceted request draws here (``calc.figure_facets_dist3``).
FACET_KINDS = ("sideviolin", "paired", "lollipop", "histogram", "ridgeline", "marginal")


def render_facets(
    kind: str,
    facets: Sequence[Any],
    *,
    palette: list[str] | None,
    bins: str | int,
    title: str,
    x_label: str,
    y_label: str,
    fmt: str,
    style: str,
    dpi: int | None,
    svg_text_as_paths: bool,
    text_fonts: dict[str, Any] | None = None,
    error_note: str | None = None,
    caveat: str | None = None,
) -> bytes:
    """The faceted figure of an item 20 variant: each panel's own groups and options. A log
    value axis on a histogram grid (``text_fonts["axes"]``) bins every panel on ln(value); the
    footnote (``error_note``, ``caveat``) is the screen's own line under the grid."""
    with heavy_imports(
        "quantized.calc.figure_facets_dist3", "quantized.calc.figure_facets_marginal",
        "quantized.calc.figure_stat_colors", "quantized.calc.figure_group_notes",
    ):
        from quantized.calc.figure_facets_dist3 import render_dist3_facets_figure
        from quantized.calc.figure_facets_marginal import render_marginal_facets_figure
        from quantized.calc.figure_group_notes import footnote_text
        from quantized.calc.figure_stat_colors import position_colors

    if kind == "ridgeline" and facets and facets[0].dist3 is not None:
        palette = ridge_palette(palette, facets[0].dist3.colors)  # every panel shares the entries

    def count(f: Any) -> int:  # a split violin colours by side, so it always has two
        return max(len(f.data), 2) if kind == "sideviolin" else len(f.data)

    if kind == "marginal":  # a group split needs one colour per group, as the flat route does
        mpanels = [
            {
                "label": f.label, "data": f.data,
                "options": f.marginal.model_dump() if f.marginal else None,
                "colors": position_colors(
                    None, palette, max(f.marginal.n_groups() if f.marginal else 0, 1)
                ),
            }
            for f in facets
        ]
        return render_marginal_facets_figure(
            mpanels, bins=bins, title=title, x_label=x_label, y_label=y_label, fmt=fmt,
            style=style, dpi=dpi, svg_text_as_paths=svg_text_as_paths, text_fonts=text_fonts,
        )
    log = log_value_axis(kind, (text_fonts or {}).get("axes"))

    def options(f: Any) -> dict[str, Any] | None:  # a log axis: each panel's bins run on ln(value)
        own = f.dist3.model_dump() if f.dist3 else None
        return {**(own or {}), "log": True} if log else own

    panels = [
        {
            "label": f.label, "data": f.data, "labels": f.labels, "options": options(f),
            "colors": position_colors(f.color_levels, palette, count(f)),
        }
        for f in facets
    ]
    return render_dist3_facets_figure(
        panels, kind=kind, bins=bins, title=title, x_label=x_label, y_label=y_label, fmt=fmt,
        style=style, dpi=dpi, svg_text_as_paths=svg_text_as_paths, text_fonts=text_fonts,
        caveat=footnote_text(error_note, caveat),
    )
