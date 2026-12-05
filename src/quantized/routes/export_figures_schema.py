"""Small wire models shared by ``routes.export_figures``'s ``FigureRequest``.

Split out purely to keep ``export_figures.py`` under the 500-line god-module
ceiling (P3.3 review, F2/F1 follow-up: threading ``greyscale`` into
``routes.export_page`` grew both that route's field docs and
``PagePanelSpec``'s -- see that module's own doc -- and left
``export_figures.py`` sitting at the ceiling with zero headroom). These three
classes are pure data shape with no route logic of their own: ``FigureFacet``/
``FigureFacetSeries`` are ``FigureRequest.facets``' element type, and
``TickFormatSpec`` is ``FigureRequest.x_fmt``/``y_fmt``/``y2_fmt``'s type --
none of the three is ever imported anywhere else in the codebase (only
``FigureRequest`` itself crosses the ``routes.export_page`` boundary), so this
split changes no call site outside ``export_figures.py``.

``_tick_fmt``, ``TickFormatSpec``'s one conversion into the plain mapping
``calc.figure_ticks`` expects, moved here with it (BUG-014, which added a
label-resolution sibling to ``export_figures.py`` and needed the room). ``routes.export_page``,
its other caller, imports it from here directly.

``_ResolvedFigure`` moved here for the same reason (BUG-016 round 2, which left
``export_figures.py`` at exactly 500 of its 500 lines -- passing with ZERO
headroom, so the next line added there would have failed the ceiling). It fits
the module's stated remit: a frozen dataclass that is pure data shape with no
route logic of its own. It is route-INTERNAL (``_``-prefixed, no pydantic, no
OpenAPI surface); ``routes.export_page`` reads the object ``_figure_series``
returns but never names the type, so this moves no call site either.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated, Any, Literal

from pydantic import BaseModel, Field, field_validator

from quantized.calc.axis_categories import XAxisKind, category_aware_x_fmt
from quantized.calc.axis_dates import date_aware_x_fmt
from quantized.calc.axis_lines import clean_lines

__all__ = [
    "SERIES_STYLES_DOC",
    "SVG_TEXT_AS_PATHS_DOC",
    "DOCUMENT_ONLY_STYLE_KEYS",
    "reject_document_only_style_keys",
    "WATERFALL_OFFSETS_DOC",
    "FigureFacet",
    "FigureFacetSeries",
    "TickFormatSpec",
]

# ── FigureRequest field descriptions ────────────────────────────────────────
# Two of ``FigureRequest``'s fields are documented through ``Field(
# description=...)`` rather than a ``#`` comment, because a comment reaches no
# generated artefact: the OpenAPI entry (and so ``lib/api/schema.d.ts``) carried
# a bare "Series Styles"/"Waterfall Offsets" title and nothing else. That matters
# most for ``series_styles``, a loose ``dict[str, Any]`` whose KEYS -- BUG-014's
# ``legend`` among them -- can be described nowhere but the field's own
# description. (BUG-013 review round, NIT 6.) The strings live here for the same
# reason the models above do: ``export_figures.py``'s 500-line ceiling.

SERIES_STYLES_DOC = (
    "Per-series style, aligned to the plotted `y_keys` order. Keys: "
    "`color`/`width`/`line`/`marker`/`marker_size`; `marker_shape` (a "
    "`MarkerShape` name -> `calc.figure._plot_kwargs`'s `_MARKER` table, "
    'falling back to "o" -- before it existed all eight on-screen marker '
    "shapes exported as filled circles while the canvas drew them correctly); "
    '`fill` ("under" or `{"vs": <channel>}`, MAIN #13); `color_by`/`colormap` '
    "(channel indices, MAIN #14 -- resolved against `dataset` by "
    "`calc.plotting.resolve_style_channels`, called from `_figure_series`); "
    '`step` ("pre"/"post"/"mid", GAP_PLOTTYPES\' Graph Builder step mark -> '
    "matplotlib `drawstyle`); and `legend` (BUG-014), the user's legend rename "
    "for that series, rendered verbatim instead of having the channel's unit "
    "appended to it a second time; `row_colors`/`row_markers` (G24 row states: "
    "one `#rrggbb` / `MarkerShape` name or null per row of the request's "
    "dataset, drawn over the series' own line by `calc.figure_row_states`; an "
    "array of any other length is ignored); `symbol_gap` / `double_line` (points, 0-50: the "
    "line stops that far short of each symbol / is drawn as two strokes that far apart) and "
    "`line_front` (true: the line over its symbols), for a plain line only "
    "(`calc.figure_line_style`); `fill_color` / `fill_alpha` / `fill_pattern` / `pattern_color` / "
    "`pattern_width` / `pattern_gap` / `edge_color` / `edge_width` / `bar_width` (the look of a "
    "bar or an area: `calc.figure_bar_look`, `calc.figure_patterns`; a bad value reads as absent); "
    '`fill_base` (`"axis"` or a Y value a fill-under runs down to), `stack_percent` (a '
    "100 % stack), `bar_side` / `bar_gap` (bars side by side: `calc.figure_bar_kinds`). "
    "An entry is a loose dict (never a strict "
    "pydantic sub-model): a bad or unrecognized value in ANY key degrades "
    "gracefully -- dropped, or rendered with matplotlib's default -- rather "
    "than 422ing the whole export. Under `group_col` (BUG-016) each entry is "
    "expanded onto the synthetic per-level series its channel produces, so "
    "every level of a grouped channel draws with that channel's style, "
    "exactly as the canvas draws it; `color_by`/`colormap` are dropped and a "
    "`fill` reference is re-indexed there (see `calc.figure_group_styles`), "
    "and a client that wants the levels to keep cycling colours omits `color` "
    "rather than sending the channel's own palette slot."
)

# ── the document-only key guard (BUG-016 round 4, review F9) ───────────────
# `colorDerived` is the frontend's PROVENANCE flag for a pinned `color`: `true`
# = the palette slot the canvas happened to give that series, `false` = a
# colour the user chose. It decides whether a GROUPED request may send the
# colour at all (`lib/exportStyles.toWireSeriesStyles`), and it is DOCUMENT
# state, never a wire field -- the client deletes it at that one boundary.
#
# Until this guard the promise had frontend-only enforcement: `series_styles`
# is a loose `dict[str, Any]`, so a leaked flag was accepted and silently
# ignored. Silence is the wrong answer for THIS key specifically. Every other
# unrecognized key is a style the renderer does not implement, and degrading
# gracefully is the documented contract (see SERIES_STYLES_DOC); a leaked
# `colorDerived` instead means the client skipped the wire boundary, so the
# colour beside it was never filtered either -- exactly the round-1 regression
# where every level of a grouped channel painted one hue. A 422 names the bug
# at the request that carries it instead of rendering a wrong figure.
#
# Deliberately a NARROW allow-nothing list, not `extra="forbid"` on a strict
# sub-model: forbidding everything unknown would break the degrade-gracefully
# contract the field doc promises and 422 an older client's harmless extras.
DOCUMENT_ONLY_STYLE_KEYS = ("colorDerived",)


def reject_document_only_style_keys(
    styles: list[dict[str, Any] | None] | None,
) -> list[dict[str, Any] | None] | None:
    """Raise ``ValueError`` (pydantic -> 422) if any entry carries a key that
    is document-only and must have been stripped at the client's wire
    boundary. Returns ``styles`` unchanged otherwise."""
    for index, entry in enumerate(styles or ()):
        if entry is None:
            continue
        for key in DOCUMENT_ONLY_STYLE_KEYS:
            if key in entry:
                raise ValueError(
                    f"series_styles[{index}] carries the document-only key "
                    f"{key!r}; it must be stripped before the request "
                    "(see lib/exportStyles.toWireSeriesStyles, BUG-016)"
                )
    return styles


WATERFALL_OFFSETS_DOC = (
    "Per-plotted-series vertical offset in Y data units, aligned to `y_keys`: "
    "the stagger a waterfall view draws on screen, which used to reach no "
    "export path at all (the exported figure overlaid the curves the canvas "
    "had separated). RESOLVED client-side "
    "(`frontend/src/lib/waterfallOffset.ts`) rather than re-derived here, "
    "because the fraction the user sets is a share of the CANVAS y-range -- a "
    "range that includes hidden series and excluded rows this request never "
    "receives, and that a zoomed canvas measures over only the rows it "
    "fetched. `dataset` keeps the true, un-shifted values; None/absent renders "
    "exactly as it did before the field existed. UNUSED on the `group_col` "
    "branch (the per-level series it synthesizes do not align 1:1 with "
    "`y_keys`, so a single offset per channel cannot say how far to stagger "
    "each level -- unlike `series_styles`, which every level of a channel "
    "shares and which IS expanded there, BUG-016) and on the "
    "`facets` branch (which renders from its own panel payloads); the client "
    "omits it for both rather than sending an offset the renderer would "
    "mis-apply. See `calc.plotting.apply_waterfall_offsets`."
)


WATERFALL_X_OFFSETS_DOC = (
    "Per-plotted-series HORIZONTAL offset in X data units, aligned to `y_keys`: "
    "the X step of a waterfall (Origin's waterfall has both an X and a Y "
    "offset; series i slides right by i*dx). RESOLVED client-side "
    "(`frontend/src/lib/waterfallOffset.ts`) for the same reason as "
    "`waterfall_offsets`: the fraction the user sets is a share of the canvas "
    "x-range. Laid out as one x block per series "
    "(`calc.plot_waterfall_x.apply_waterfall_x_offsets`), the canvas' own "
    "layout. None/absent/all-zero renders exactly as before the field existed; "
    "unused on the `group_col`/encoding/`facets` branches, which the client "
    "never sends it for."
)

SVG_TEXT_AS_PATHS_DOC = (
    "SVG only (ignored for pdf/png/tiff): write every glyph -- mathtext "
    "included -- as a path outline instead of live `<text>` (matplotlib "
    '`svg.fonttype = "path"` for this render; the default `false` keeps '
    'the export-wide `"none"`, i.e. editable text). The outlined SVG needs '
    "no installed font, which is what the Copy Figure clipboard SVG asks for: "
    "a paste target lacking the render's fonts (DejaVu Sans, cmsy10) would "
    "otherwise substitute its own. On `/api/export/figure-page` the PAGE "
    "request's flag applies; a nested panel `figure`'s own flag is unused. "
    "See `calc.figure_render.savefig_bytes`."
)


LOG_OFFSETS_DOC = (
    "Per-plotted-series offset in whole DECADES, aligned to `y_keys` (audit "
    "P2.3): series i is drawn at y * 10**k_i -- a rigid shift of k_i decades "
    "on a log y axis, where an additive stagger means nothing -- and its "
    "legend name gains ' ×10^k' before the unit, exactly as the canvas shows "
    "it (`frontend/src/lib/logOffset.ts`). `dataset` keeps the true values. "
    "A non-integer, non-finite or |k| > 30 entry is no offset. UNUSED on the "
    "`group_col` and `facets` branches, which the client never sends it for "
    "(the canvas does not offset those either). See "
    "`calc.plot_log_offsets.apply_log_offsets`."
)


ANALYSIS_OVERLAYS_DOC = (
    "Per-plotted-series flag, aligned to `y_keys` (gap audit 6 lane K): true "
    "marks an ANALYSIS OVERLAY the client appended -- a fit curve, its band "
    "edges, an estimated baseline or peak markers "
    "(`frontend/src/lib/figureSpecOverlays.ts`). It is drawn and named in the "
    "legend like any series, but never feeds an automatic Y / Y2 title: the "
    "canvas titles its axes from the plotted channels alone, so a fitted "
    "'signal' exported as 'signal, fit, 95% CI low'. Absent = no "
    "overlays; otherwise exactly one flag per `y_keys` entry (422 if not). "
    "See `routes.export_figures_labels.solo_axis_label`."
)


def check_overlay_flags(req: Any) -> Any:
    """``ValueError`` (pydantic -> 422) unless ``req.analysis_overlays`` is
    absent or holds exactly one flag per ``req.y_keys`` entry."""
    flags = req.analysis_overlays
    if flags is not None and (req.y_keys is None or len(flags) != len(req.y_keys)):
        raise ValueError(
            f"analysis_overlays has {len(flags)} flags for "
            f"{'no' if req.y_keys is None else len(req.y_keys)} y_keys; send one per y_keys entry"
        )
    return req


class FigureFacetSeries(BaseModel):
    label: str
    y: list[float | None]
    # P1.4 (with `FigureRequest.encoding` only): the channel's legend rename,
    # BUG-014's `series_styles[i].legend`, which an encoded name is built on.
    legend: str | None = None
    # FEATURE-001: the series' own CHANNEL's chosen style -- `series_styles`'
    # keys (`SERIES_STYLES_DOC`), sent under the grouped rule (a palette-
    # derived colour never rides; `lib/exportStyles.toWireSeriesStyles`). One
    # style per channel, applied in every panel: an unencoded panel draws it
    # as the flat renderer would (`calc.figure_facets.draw_facet_grid`), an
    # encoded or grouped one lays the encoding over it
    # (`calc.plotting_encoded_facets`). Same document-only-key guard.
    style: dict[str, Any] | None = None

    @field_validator("style")
    @classmethod
    def _no_document_only_keys(cls, style: dict[str, Any] | None) -> dict[str, Any] | None:
        reject_document_only_style_keys([style])
        return style


class FigureFacet(BaseModel):
    """One xy small-multiples panel (FIGURE_AUTHORING_WORKFLOW_PLAN F4.4 —
    the export half of Stage's facet-by-column grid, `store.facetKey` /
    `lib/facet.facetPayloads`). RESOLVED, not re-derived: the frontend
    already computed each panel's row slice (level ordering + binning,
    `lib/figureSpecFacets.ts`'s `buildFacetSpecs`) and ships it here verbatim,
    so this route never re-slices `dataset` itself and can never disagree with
    what Stage showed on screen. Mirrors `StatplotFacet`/`CategoricalFacet`'s
    established "resolved facet panel" shape (`routes/export_statplots.py`).
    `x`/each series' `y` may carry `null` for a non-finite cell (the
    frontend's null-gap wire convention, same as every DataStruct value);
    `calc.figure_facets` treats it as NaN via `np.asarray(..., dtype=float)`,
    matplotlib's own gap convention. Each series' `label` is likewise
    FINISHED legend text, composed client-side by the same rule the flat
    path's `series_styles[i].legend` is rendered under — a user's legend
    rename verbatim, otherwise "label (unit)" (BUG-014). `series_styles` is
    unused on this branch, so a panel label has no second source here."""

    label: str
    x: list[float | None]
    series: list[FigureFacetSeries]
    # P1.4 residual 3 (with `FigureRequest.encoding`, or `group_col` alone):
    # the dataset row behind each `x` entry and the Y channel behind each
    # series, so the route re-splits the panel by the encoding and/or group
    # (`calc.plotting_encoded_facets`). F4.2c (a): with `excluded_rows`,
    # `rows` names a greyed panel's FULL level rows for the mask, split or
    # not (`calc.figure_facets_excluded`).
    rows: list[int] | None = None
    channels: list[int] | None = None


GridDash = Literal[
    "solid", "dash", "dot", "dashdot", "dashdotdot", "shortdash", "shortdot", "shortdashdot"
]


class TickLookSpec(BaseModel):
    """One kind of tick (``calc.axis_lines``): direction, length and width in points."""

    dir: Literal["in", "out", "both", "none"] | None = None
    length: float | None = Field(default=None, ge=0, le=24)
    width: float | None = Field(default=None, gt=0, le=6)


class AxisLineSpec(BaseModel):
    show: bool | None = None
    width: float | None = Field(default=None, gt=0, le=8)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class OppositeSpec(BaseModel):
    line: bool | None = None
    ticks: bool | None = None
    labels: bool | None = None


class TickLabelsSpec(BaseModel):
    show: bool | None = None
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    family: str | None = Field(default=None, max_length=64)
    bold: bool | None = None


class SpecialGridSpec(BaseModel):
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    width: float | None = Field(default=None, gt=0, le=8)
    dash: GridDash | None = None


class SpecialTickSpec(BaseModel):
    """One typed tick with a look of its own (``calc.axis_lines``), found by its position."""

    at: float = Field(allow_inf_nan=False)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    length: float | None = Field(default=None, ge=0, le=24)
    grid: SpecialGridSpec | None = None


class AxisLinesSpec(BaseModel):
    """The Axis popup's "Line & ticks" fields (``calc.axis_lines``)."""

    line: AxisLineSpec | None = None
    major: TickLookSpec | None = None
    minor: TickLookSpec | None = None
    opposite: OppositeSpec | None = None
    labels: TickLabelsSpec | None = None
    special: list[SpecialTickSpec] | None = Field(default=None, max_length=50)


class AxisGridSpec(BaseModel):
    """One axis' grid lines (the screen's ``AxisGrid``)."""

    major: bool = False
    minor: bool = False
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    dash: GridDash | None = None
    # Item 54: a width of its own (pt) and a look of its own for the minor lines
    # (absent = the major's, as before).
    width: float | None = Field(default=None, gt=0, le=8)
    minorColor: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    minorWidth: float | None = Field(default=None, gt=0, le=8)
    minorDash: GridDash | None = None


class TopAxisSpec(BaseModel):
    """A top X axis showing a transform of X (``calc.axis_top``)."""

    kind: Literal["reciprocal", "dspacing", "linear", "expr"]
    # ``expr``: any expression f(x) of the bottom axis (``calc.axis_expr``, no
    # eval); one that does not parse draws no top axis rather than failing.
    expr: str | None = Field(default=None, max_length=200)
    factor: float | None = None
    shift: float | None = None
    wavelength: float | None = Field(default=None, gt=0, le=100)
    title: str | None = Field(default=None, max_length=200)
    step: float | None = Field(default=None, gt=0)
    digits: int | None = Field(default=None, ge=0, le=12)
    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


class CustomTicksSpec(BaseModel):
    """Explicit major ticks, optionally labelled (``calc.axis_scales``)."""

    at: list[float] = Field(min_length=1, max_length=50)
    labels: list[Annotated[str, Field(max_length=100)]] | None = Field(default=None, max_length=50)


class TickFormatSpec(BaseModel):
    """Wire model for the screen's `AxisFormat` (MAIN #24,
    `frontend/src/lib/types.ts`): the tick-label number format for one axis.
    `"auto"` (the default) leaves matplotlib's own formatter untouched --
    see `calc.figure_ticks.axis_tick_formatter`."""

    mode: Literal["auto", "fixed", "sci", "eng", "date", "time", "datetime", "clock"] = "auto"
    digits: float = 2
    # The longest tick label the screen drew, in characters: the export's calendar ticks
    # then step as the screen's did (``calc.date_ticks``). Sent by the live export only.
    labelChars: int | None = Field(default=None, ge=1, le=64)
    # Figures-audit #6: the Axis dialog's optional extras (``calc.axis_extras``).
    divide: float | None = Field(default=None, gt=0)
    # False: no "x factor" offset text (Origin's own "Divide by" draws none).
    divideMark: bool | None = None
    minor: int | None = Field(default=None, ge=0, le=20)
    ticks: Literal["in", "out", "both"] | None = None
    size: float | None = Field(default=None, gt=0, le=72)
    base: Literal["e", "2"] | None = None
    # Origin's Offset reciprocal on a linear axis (``calc.axis_offset_recip``): v at -1 / (v + c).
    recipOffset: float | None = Field(default=None, allow_inf_nan=False)
    # The decimal format's number looks (``calc.number_pattern``): commas in the integer digits,
    # a percent (value x 100 + "%"), or a custom pattern (an invalid one is ignored).
    thousands: bool | None = None
    percent: bool | None = None
    pattern: str | None = Field(default=None, max_length=40)
    # Text around each numeric tick label (``calc.axis_extras``).
    prefix: str | None = Field(default=None, max_length=12)
    suffix: str | None = Field(default=None, max_length=12)
    # Y-axis breaks (``calc.axis_breaks``): elided ``[lo, hi]`` stretches of a
    # linear Y / Y2 axis. Validated there; an invalid entry is dropped.
    breaks: list[tuple[float, float]] | None = Field(default=None, max_length=4)
    # How each break is drawn (``calc.axis_break_look``): validated where it is read, so an
    # invalid value is dropped, never a 422.
    breakLook: dict[str, Any] | None = None
    # Gap-audit-2 #5: the axis-look fields (``calc.axis_style``).
    reverse: bool | None = None
    anchor: float | None = Field(default=None, allow_inf_nan=False)  # item 24
    equal: bool | None = None  # Y only: 1 X unit = 1 Y unit (plan item 24)
    rotate: float | None = Field(default=None, ge=-90, le=90)
    offset: float | None = Field(default=None, ge=0, le=72)
    grid: AxisGridSpec | None = None
    top: TopAxisSpec | None = None
    # Gap audit 4 G17: probability scale, custom ticks, axis crossing
    # (``calc.axis_scales``, ``calc.axis_cross``).
    prob: Literal["fraction", "percent", "probit", "logit"] | None = None
    custom: CustomTicksSpec | None = None
    cross: float | None = None
    # Item 54: axis line, tick look and opposite side (``calc.axis_lines``). An invalid
    # piece is dropped, never a 422: a file's value is untrusted and the screen
    # draws what is valid of it.
    lines: AxisLinesSpec | None = None

    @field_validator("lines", mode="before")
    @classmethod
    def _clean_lines(cls, v: Any) -> Any:
        return clean_lines(v)


@dataclass(frozen=True)
class _ResolvedFigure:
    """``export_figures._figure_series``'s resolved output, in DISPLAY
    (``y_keys``) order. ``y2_mask[i]`` is ``True`` when ``series[i]`` is one of
    ``req.y2_keys`` (see ``calc.plotting.PlotState.y2_keys``) -- all-``False``
    (the default, ``req.y2_keys`` absent) means "no secondary axis", the pre-y2
    shape.

    ``error_spans`` is ``req.error_spans`` scaled by ``req.log_offsets`` (P2.3
    review finding 3, ``calc.plot_log_offsets.scale_error_spans``) on the flat
    (non-grouped) path -- log offsets are refused together with a group split
    (see ``_figure_series``' own doc), so the grouped branch forwards
    ``req.error_spans`` unscaled. Callers read THIS field for the render, never
    ``req.error_spans`` directly, so a PDF/SVG/PNG export can never disagree
    with the canvas about how large an offset series' whiskers are."""

    x: Any
    series: list[tuple[str, Any]]
    x_label: str
    y_label: str
    styles: list[dict[str, Any] | None] | None
    y2_mask: list[bool]
    y2_label: str
    error_spans: Sequence[Mapping[str, Any] | None] | None = None
    # The plotted X is a timestamp column (`calc.axis_dates.x_is_datetime`):
    # an auto X format then draws dates (`_x_tick_fmt`), as the screen does --
    # or an Origin text (category) column, drawn as its labels at 1..N.
    x_axis: XAxisKind = XAxisKind()
    y_axis: XAxisKind = XAxisKind()  # the left Y: a date or time-of-day axis (``resolve_y_axis``)


def _x_tick_fmt(spec: TickFormatSpec | None, resolved: _ResolvedFigure) -> dict[str, Any] | None:
    """``_tick_fmt`` for the X axis, date-aware (worksheet audit #7):
    ``auto`` on a timestamp X draws calendar dates on export as on screen."""
    fmt = date_aware_x_fmt(
        _tick_fmt(spec),
        resolved.x_axis.is_datetime,
        resolved.x_axis.is_clock,
        resolved.x_axis.is_date_only,
    )
    fmt = category_aware_x_fmt(fmt, resolved.x_axis.categories, resolved.x_axis.cat_base)
    return _with_time_pattern(fmt, resolved.x_axis)


def _with_time_pattern(fmt: Mapping[str, Any] | None, axis: XAxisKind) -> dict[str, Any] | None:
    """``fmt`` as a plain mapping; a date or clock format also carries the column's own display
    pattern, which decides its tick labels (``calc.time_patterns``)."""
    out = dict(fmt) if fmt is not None else None
    timed = out is not None and out.get("mode") in ("date", "time", "datetime", "clock")
    if out is not None and timed and axis.time_pattern:
        out["timePattern"] = axis.time_pattern
        out["timeKind"] = "time" if axis.is_clock else "date"
    return out


def _y_tick_fmt(spec: TickFormatSpec | None, resolved: _ResolvedFigure) -> dict[str, Any] | None:
    """``_tick_fmt`` for the left Y axis, date-aware like X: ``auto`` on a date or time-of-day Y
    draws it as one, as the screen does."""
    y = resolved.y_axis
    fmt = date_aware_x_fmt(_tick_fmt(spec), y.is_datetime, y.is_clock, y.is_date_only)
    return _with_time_pattern(category_aware_x_fmt(fmt, y.categories, y.cat_base), y)


def _tick_fmt(spec: TickFormatSpec | None) -> dict[str, Any] | None:
    """``TickFormatSpec`` (route-layer pydantic) -> the plain mapping
    ``calc.figure_ticks.axis_tick_formatter`` expects (calc/ never imports
    pydantic — see the layering guard)."""
    return spec.model_dump() if spec is not None else None
