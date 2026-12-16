"""Figure export routes: render a dataset's channels to a publication figure.

Wraps ``calc.figure`` (basic plots, incl. the y2/secondary-axis twinx split —
see ``calc.figure_y2``). Two sets of siblings were split out to stay under
the 500-line god-module ceiling, both along the ``_figure_series`` seam —
a route belongs here only if it takes a ``dataset`` + channel picks:

* ``routes.export_figures_aux`` — map/corner/ternary/field (G15 plots: ``..._plots2``);
* ``routes.export_statplots`` — statplot (box/violin/Q-Q/histogram) and the
  categorical bar chart, i.e. the StatStage export half, which takes
  pre-aggregated arrays instead.

Output formats: PDF/SVG/PNG/TIFF. No formatting logic here — renderers own
it. Filenames are sanitized before reaching the Content-Disposition header.
"""

from __future__ import annotations

import json
import threading
from dataclasses import replace
from functools import partial
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import Field, StrictBool, field_validator, model_validator

from quantized.calc.figure_dense_choice import dense_markers_rasterized as rasterized
from quantized.calc.figure_group_styles import expand_grouped_series_styles
from quantized.calc.figure_hist import hist_axis_titles
from quantized.calc.figure_overlay_scale import mark_overlay_styles
from quantized.calc.figure_warnings import collect_figure_warnings
from quantized.calc.plot_curve_offsets import apply_curve_offsets
from quantized.calc.plot_log_offsets import apply_log_offsets, scale_error_spans
from quantized.calc.plot_waterfall_x import apply_waterfall_x_offsets
from quantized.calc.plotting import (
    PlotState,
    apply_waterfall_offsets,
    build_grouped_series,
    build_series,
    resolve_style_channels,
    validate_y2_subset,
)
from quantized.calc.render_lock import acquire_render_lock
from quantized.calc.tick_hint import HINT_MAX
from quantized.datastruct import DataStruct
from quantized.heavy_import import heavy_imports
from quantized.routes import export_figures_multi_y as multi_y  # Y3+ axes (gap audit 4 G11)
from quantized.routes._datasetcache import CachedDatasetRequest, resolve_or_409
from quantized.routes._disconnect import run_watching_disconnect
from quantized.routes._errors import CALC_ERRORS_WITH_LOCK, raise_calc_error
from quantized.routes._export_common import (
    _DPI_MAX,
    _DPI_MIN,
    _FIGURE_MIME,
    _attachment,
    _safe_name,
)
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes.export_figures_axis_titles import AxisTitleFields
from quantized.routes.export_figures_encoded import (
    ExcludedRowsFields,
    FigureEncoding,
    resolve_encoded_figure,
)
from quantized.routes.export_figures_facets import (
    _render_facets_bytes,
    _render_facets_map,
    _request_dataset,
)
from quantized.routes.export_figures_labels import (
    apply_offset_disclosure_to_renames,
    channel_axis_title,
    derived_axis_label,
    legend_unit_on_axis,
    percent_titles,
    series_legends,
    series_names,
    solo_axis_label,
    y_title_series,
)
from quantized.routes.export_figures_offsets import CurveOffsetFields
from quantized.routes.export_figures_origin import OriginFigureFields
from quantized.routes.export_figures_plots2 import Plots2Fields, render_plots2_request
from quantized.routes.export_figures_polar import PolarFields, refuse_polar, render_polar_request
from quantized.routes.export_figures_render import flat_render_kwargs as _flat_render_kwargs
from quantized.routes.export_figures_schema import (
    ANALYSIS_OVERLAYS_DOC,
    SERIES_STYLES_DOC,
    SVG_TEXT_AS_PATHS_DOC,
    FigureFacet,
    TickFormatSpec,
    _ResolvedFigure,
    check_overlay_flags,
    reject_document_only_style_keys,
)
from quantized.routes.export_figures_xtime import XTimeFields, map_cats, resolve_axes, x_title_unit

router = APIRouter(prefix="/api/export", tags=["export"], route_class=OffloopJSONRoute)

# Response header carrying the render's warnings (calc.figure_warnings).
FIGURE_WARNINGS_HEADER = "X-Figure-Warnings"


class FigureRequest(
    CachedDatasetRequest, ExcludedRowsFields, AxisTitleFields, PolarFields, Plots2Fields,
    multi_y.MultiYFields, OriginFigureFields, XTimeFields, CurveOffsetFields,
):
    # `dataset`/`dataset_handle` come from CachedDatasetRequest; only
    # /figure-hitmap caches a posted dataset (see _request_dataset).
    x_key: int | str | None = None
    y_keys: list[int | str] | None = None
    x_log: bool = False
    y_log: bool = False
    # MAIN #12 (Arrhenius reciprocal axis): "linear"/"log"/"reciprocal", the
    # scale source of truth when set; x_log/y_log are the back-compat
    # fallback for an older caller (see calc.figure_scale.resolve_axis_scale).
    x_scale: str | None = None
    y_scale: str | None = None
    # MAIN #24: tick-label number format, mirroring the screen's xFmt/yFmt
    # (a screen y2 axis maps to this request's OWN `y2_fmt` field below, not
    # `y_fmt`). None = auto (omit to keep requests lean).
    x_fmt: TickFormatSpec | None = None
    y_fmt: TickFormatSpec | None = None
    x_step: float | None = None
    y_step: float | None = None
    # Secondary (right) Y axis, matplotlib twinx (MAIN y2-export-parity):
    # `y2_keys` is a SUBSET of `y_keys` (every entry must also be in
    # `y_keys`, else 422 -- see `calc.plotting.validate_y2_subset`) naming
    # which of the plotted channels draw against the secondary axis; the
    # rest stay on the primary axis. None/empty = today's single-axis
    # behaviour, byte-identical. `y2_label` mirrors `y_label` (None = auto-
    # derive "label (unit)" when there's exactly one y2 series); `y2_scale`/
    # `y2_fmt`/`y2_step` mirror their primary-axis counterparts but apply
    # only to the secondary axis. A fixed secondary range rides
    # `overrides["y2_lim"]` (the same [lo, hi] shape as `x_lim`/`y_lim`).
    y2_keys: list[int | str] | None = None
    y2_label: str | None = None
    y2_scale: str | None = None
    y2_fmt: TickFormatSpec | None = None
    y2_step: float | None = None
    # Audit 6 lane L: the increments the focused canvas DREW on automatic
    # axes, a hint the export takes only when it fits the laid-out axes
    # (calc.tick_hint); a typed `*_step` wins. Positive, finite and below
    # HINT_MAX, or 422 (review N4).
    x_step_hint: float | None = Field(None, gt=0, lt=HINT_MAX, allow_inf_nan=False)
    y_step_hint: float | None = Field(None, gt=0, lt=HINT_MAX, allow_inf_nan=False)
    y2_step_hint: float | None = Field(None, gt=0, lt=HINT_MAX, allow_inf_nan=False)
    # GUI_INTERACTION #12 Slice 5: an optional categorical column that
    # splits every `y_keys` channel into one series per (channel, group
    # level) instead of one series per channel -- the Graph Builder "group"
    # zone's colour split (`lib/plotspec.ts`'s `buildXY`), now representable
    # on the export wire (`calc.plotting.build_grouped_series`). None
    # (default) = today's behaviour, byte-identical. Every synthetic series
    # lands on the PRIMARY axis (`buildXY` never assigns `axis: 1` to a
    # grouped series), so combining `group_col` with `y2_keys` is rejected
    # (422) rather than inventing a secondary-axis semantic for it -- see
    # `_figure_series`. `series_styles` IS applied here (BUG-016 -- this doc
    # used to claim the opposite, and that "the screen never assigns per-level
    # colors either"): the screen gives EVERY level of a channel that
    # channel's one style, explicit colour included, so the branch expands the
    # `y_keys`-aligned list onto the synthetic series. What it does NOT give a
    # level is a colour nobody chose -- an unstyled level takes the palette
    # slot at its OWN display position, which one channel-aligned entry cannot
    # express, so the client omits `color` for a grouped request and
    # matplotlib's cycle colours the levels as before. The measured rule, and
    # the two keys that cannot expand verbatim, are in
    # `calc.figure_group_styles`. `legend` is a LABEL, not a stroke: it
    # replaces the channel-label half of `"{label} ({group}={level})"`.
    group_col: int | None = None
    # P1.4 Graph Builder Color-by / Symbol-by / legend-label source: with any
    # column set, `group_col` + these factors split the series together and
    # each series gets its level's colour/glyph and label-source legend -- see
    # `routes.export_figures_encoded` / `calc.plotting_encoded`. None (default)
    # = today's behaviour, byte-identical.
    encoding: FigureEncoding | None = None
    # FIGURE_AUTHORING_WORKFLOW_PLAN F4.4 (export half): one xy small-
    # multiples panel per facet-column level, RESOLVED client-side
    # (`lib/facet.facetPayloads`, wrapped by `lib/figureSpecFacets.ts`)
    # rather than a raw column index -- so this
    # route never re-derives level ordering/binning and can never disagree
    # with what Stage showed on screen. None/absent (default) = today's
    # single-panel behaviour, byte-identical; most other fields on this
    # request (`overrides`/`series_styles`/`error_spans`/`y2_keys`/...) stay
    # required by the schema but UNUSED once `facets` is set -- the same
    # "wire shape stays whole, semantics switch" contract
    # `StatplotFigureRequest.facets`/`CategoricalFigureRequest.facets`
    # already use (`routes/export_statplots.py`). `dataset`/`x_key`/`y_keys`
    # are the one exception: they're still resolved (via `_figure_series`,
    # discarding its `series`/`x`) purely to derive "label (unit)" axis
    # labels when `x_label`/`y_label` are absent -- the fix-round C4 finding
    # (a bare `req.x_label or ""` silently dropped auto-derived labels on
    # this branch). Renders via `calc.figure_facets.render_facets_figure`:
    # one shared x-domain across every panel, each panel keeping its own
    # independent y-autoscale (see that function's own doc for why), and the
    # SAME axis-scale/tick-format resolution the flat path uses
    # (`x_scale`/`y_scale` via `calc.figure_scale.resolve_axis_scale`,
    # `x_fmt`/`y_fmt` via `calc.figure_ticks.apply_tick_formats`) -- the
    # fix-round C1 finding (this branch previously only honored the legacy
    # `x_log`/`y_log` booleans, which the frontend never sends).
    facets: list[FigureFacet] | None = None
    fmt: str = "pdf"
    style: str = "default"  # publication preset: aps / report / web / …
    dpi: int = 200  # raster (png/tiff) resolution; ignored by vector formats
    # MAIN_PLAN #35: transparent canvas instead of the preset background —
    # what "Copy figure" needs to paste cleanly onto a coloured slide.
    transparent: bool = False
    # PRIMARY_SOFTWARE_AUDIT_PLAN P3.3: print-safe export -- every series'
    # colour is overridden to a position-based grey ramp and the dash/marker
    # cycle is forced (see `calc.figure_greyscale`'s module doc). An
    # EXPORT-ONLY transform: the on-screen canvas stays coloured regardless
    # of this flag, so it is a user-chosen export option, not a derived
    # style, and does not touch the P3.3 screen/export style-parity
    # invariant that `series_styles` above exists to satisfy. With `facets`
    # set (U2) it greys every panel's series once over the whole grid
    # (`calc.figure_greyscale.greyscale_facet_panels`). Also reachable
    # embedded in a page panel (`routes.export_page.PagePanelSpec.figure` is
    # this SAME `FigureRequest`): review fix P3.3-F1 threaded this field
    # into `calc.figure_page.PagePanel.greyscale`, honored PER PANEL there
    # too -- it used to 200 and silently render as if it were `False` on
    # that route (a real bug, not a documented no-op).
    # `/api/export/map-figure` (contour/heatmap/surface/waterfall) has NO
    # `greyscale` field at all, deliberately: every one of its `kind`s colours
    # by a continuous z-value through `cmap`, the same "colour IS the plotted
    # quantity" case this flag already leaves untouched for a `color_by`
    # scatter above -- there is no categorical per-series palette there for a
    # print-safe ramp to replace.
    greyscale: bool = False
    # MAIN_PLAN #36: per-series error spans, mirroring the frontend's
    # ErrorSpan — {x?: {plus, minus}, y?: {plus, minus}} with independent
    # magnitudes so an asymmetric pair survives to the exported figure.
    error_spans: list[dict[str, Any] | None] | None = None
    # #54 Stage 3: page size in inches (from the window's PageSetup) — overrides
    # the preset's figure size. None = the preset's own size (today's behaviour).
    width_in: float | None = None
    height_in: float | None = None
    title: str = ""  # optional figure title
    x_label: str | None = None  # override the auto-derived axis labels (None = derive)
    y_label: str | None = None
    # Two FIELD DOCS, not `#` comments (BUG-013 review round, NIT 6): a `#`
    # comment reaches no generated artefact, so an OpenAPI consumer saw a bare
    # "Waterfall Offsets"/"Series Styles" title -- and `series_styles` is a
    # loose dict whose keys (BUG-014's `legend` among them) can be documented
    # nowhere else. The strings live in `export_figures_schema` for the same
    # reason that module holds `FigureRequest`'s wire models: this file's
    # 500-line ceiling. See there for the text.
    series_styles: list[dict[str, Any] | None] | None = Field(
        default=None, description=SERIES_STYLES_DOC
    )
    analysis_overlays: list[StrictBool] | None = Field(
        default=None, description=ANALYSIS_OVERLAYS_DOC
    )
    svg_text_as_paths: bool = Field(default=False, description=SVG_TEXT_AS_PATHS_DOC)
    rasterize_dense_markers: bool = False
    # Property-panel overrides (gap #11): fonts / legend / ticks / spines /
    # limits / margins / grid / annotations — validated in calc.
    overrides: dict[str, Any] | None = None
    filename: str = "figure"

    # BUG-016 round 4 (review F9): refuse a leaked DOCUMENT-only style key.
    # The rule and why this one key is a 422 rather than a graceful degrade
    # live with the list itself, in `export_figures_schema`. Declared on this
    # model, so the page route inherits it through `PagePanelSpec.figure`.
    _no_document_keys = field_validator("series_styles")(reject_document_only_style_keys)

    @model_validator(mode="after")
    def _overlay_flags_align(self) -> FigureRequest:
        """Review #10: one ``analysis_overlays`` flag per ``y_keys`` entry, or a
        422 -- an appender that forgot to pad would otherwise mislabel the
        auto title silently."""
        check_overlay_flags(self)
        return self


def _figure_series(req: FigureRequest, ds: DataStruct | None = None) -> _ResolvedFigure:
    """Resolve a ``FigureRequest``'s dataset + channel picks into the
    renderer's inputs — shared by ``/figure``, ``/figure-hitmap``, and the
    figure-page route (``routes.export_page``). Caller-supplied labels
    override the auto-derived "label (unit)" strings (``y2_label`` derives
    the same way as ``y_label``, but from the y2 subset only). ``styles`` is
    ``req.series_styles`` resolved against ``ds``/the plotted channel order
    (MAIN #13/#14's ``fill``/``color_by`` channel references —
    ``calc.plotting.resolve_style_channels``) — the ONLY place this
    resolution happens, so every figure-export route gets it for free.
    Raises ``ValueError`` when ``req.y2_keys`` isn't a subset of ``req.y_keys``
    (``calc.plotting.validate_y2_subset``, 422'd by every caller's ``except``).

    ``req.waterfall_offsets`` (BUG-013) shifts each resolved series up by its
    own offset (``calc.plotting.apply_waterfall_offsets``), so every caller of
    this helper exports the waterfall stagger the canvas shows, and
    ``req.waterfall_x_offsets`` its X step (``calc.plot_waterfall_x``).

    ``req.group_col`` (GUI_INTERACTION #12 Slice 5) switches to the grouped
    resolve path (``calc.plotting.build_grouped_series``): every ``y_keys``
    channel becomes one series per group level instead of one series per
    channel, matching the screen's ``buildXY`` colour split; ``styles`` is
    ``series_styles`` expanded onto them (BUG-016, below). Mutually
    exclusive with ``req.y2_keys`` (raises ``ValueError`` -- ``buildXY``
    never assigns a grouped series to the secondary axis, so there's no
    sound semantic to invent for the combination). ``ds`` is the already-
    resolved dataset when the caller has one (the preview route)."""
    refuse_polar(req)  # no polar renderer on /figure-hitmap or a page panel
    multi_y.refuse_multi_y(req)  # Y3+ axes: not with facets / a group split / an encoding
    if ds is None:
        ds = _request_dataset(req)

    x_dt, yd, sec = axes = resolve_axes(ds, req)  # dates on X, Y, Y2, Y3+; a text X its labels
    if req.encoding is not None and req.encoding.active():  # P1.4, before group_col
        return replace(resolve_encoded_figure(
            ds, req.encoding, x_key=req.x_key, y_keys=req.y_keys, group_col=req.group_col,
            y2_keys=req.y2_keys, series_styles=req.series_styles, error_spans=req.error_spans,
            x_label=req.x_label, y_label=req.y_label, excluded=req,
        ), x_axis=x_dt)

    if req.group_col is not None:
        if req.y2_keys:
            raise ValueError(
                "group_col cannot be combined with y2_keys -- a group split "
                "puts every synthetic per-level series on the primary axis "
                "(buildXY never assigns axis: 1); move the secondary-axis "
                "series to the primary axis first"
            )
        y_keys = list(req.y_keys) if req.y_keys is not None else list(range(ds.n_channels))
        # BUG-014: a legend rename rides `series_styles[i].legend`, aligned to `y_keys`. This
        # branch expands each y channel into one series PER LEVEL, so the override cannot name
        # a finished series name the way it does on the flat path -- it replaces the
        # CHANNEL-label half of `build_grouped_series`' own `"{y_label} ({group}={level})"`
        # template, byte-for-byte what the pre-BUG-014 wire produced (the rename used to
        # arrive as a rewritten `dataset.labels[ch]`).
        grouped = build_grouped_series(
            ds, req.x_key, y_keys, req.group_col, series_legends(req.series_styles, len(y_keys))
        )
        x_label = derived_axis_label(req.x_label, grouped.x_label, grouped.x_unit)
        y_label = channel_axis_title(req.y_label, ds, y_keys)
        g_series: list[tuple[str, Any]] = [
            (derived_axis_label(None, s.label, s.unit), s.values) for s in grouped.series
        ]
        # BUG-016: every level draws with its channel's style, as the canvas
        # does -- `calc.figure_group_styles` carries the measured rule.
        g_styles = expand_grouped_series_styles(
            resolve_style_channels(ds, y_keys, req.series_styles), len(y_keys), len(g_series)
        )
        # error_spans unscaled: log_offsets are refused with group_col.
        return _ResolvedFigure(
            grouped.x, g_series, x_label, y_label, g_styles,
            [False] * len(g_series), "", req.error_spans, x_dt,
        )

    validate_y2_subset(req.y_keys, req.y2_keys)
    state = PlotState(
        x_key=req.x_key,
        y_keys=tuple(req.y_keys) if req.y_keys is not None else None,
        y2_keys=tuple(req.y2_keys) if req.y2_keys is not None else None,
        x_log=req.x_log,
        y_log=req.y_log,
    )
    plot = multi_y.tag_extra_axes(build_series(ds, state), req)  # Y3+ series: axis 2, 3, ...
    plot_series = apply_log_offsets(plot.series, req.log_offsets)  # P2.3 decade offsets
    # BUG-014 rename is verbatim (series_legends docs); offset disclosure (finding 6) is separate.
    legends, offsets = series_legends(req.series_styles, len(plot_series)), req.log_offsets
    y_series = y_title_series(plot_series, [yd, sec.y2, *sec.extra])  # a date or clock axis: no "s"
    titled = apply_offset_disclosure_to_renames(series_names(y_series, legends), legends, offsets)
    # UX8-C: a shared-unit graph's LEGEND omits the unit, as on screen; auto axis titles keep it.
    on_axis = legend_unit_on_axis(ds.metadata, plot_series)
    names = series_names(y_series, legends, unit_on_axis=on_axis)  # no raw "s" on a date axis
    names = apply_offset_disclosure_to_renames(names, legends, offsets)
    overlays = req.analysis_overlays  # never in an auto title (lane K)
    x_over, y_over = hist_axis_titles(
        req.x_label, req.y_label, req.series_styles, plot_series, overlays
    )
    x_label = derived_axis_label(x_over, plot.x_label, x_title_unit(x_dt, plot.x_unit))
    y_label = solo_axis_label(y_over, titled, y_series, 0, overlays, legends)
    y2_label = solo_axis_label(req.y2_label, titled, y_series, 1, overlays, legends)
    series: list[tuple[str, Any]] = apply_waterfall_offsets(
        [(name, s.values) for name, s in zip(names, plot_series, strict=True)],
        req.waterfall_offsets,
    )
    styles = resolve_style_channels(ds, req.y_keys, req.series_styles)
    styles = mark_overlay_styles(styles, overlays)  # no autoscale (figure_overlay_scale)
    y_label, y2_label = percent_titles(req, styles, plot_series, y_label, y2_label)
    y2_mask = [s.axis == 1 for s in plot.series]
    spans = scale_error_spans(req.error_spans, req.log_offsets)  # finding 3
    x, series, styles, spans = apply_waterfall_x_offsets(  # Origin's X step: one x block per series
        plot.x, series, styles, spans, req.waterfall_x_offsets
    )
    curve = [c.model_dump() if c else None for c in req.curve_offsets or ()]  # per curve
    x, series, styles, spans = apply_curve_offsets(
        x, series, styles, spans, curve, x_blocks=not req.waterfall_x_offsets
    )
    x, series = map_cats(x, series, y2_mask, req)  # a category X / Y: positions
    return _ResolvedFigure(x, series, x_label, y_label, styles, y2_mask, y2_label, spans, *axes)


def render_figure_request(req: FigureRequest, *, fmt: str, dpi: int) -> bytes:
    """Render ``req`` to ``fmt`` bytes at ``dpi`` (clamped) -- the ONE body of
    ``/figure``, shared with the report exporter (``routes.report_figures``,
    PRIMARY_SOFTWARE_AUDIT_PLAN P3.6) so a figure embedded in a Word/PowerPoint
    /HTML report is byte-for-byte the figure this route exports for the same
    request. ``fmt`` overrides ``req.fmt`` (the report path needs a PNG and an
    SVG of one spec). Raises the ``CALC_ERRORS_WITH_LOCK`` family; the caller
    maps them (``/figure`` -> 422/503, the report -> a named placeholder)."""
    dpi = max(_DPI_MIN, min(_DPI_MAX, dpi))
    if req.polar is not None:  # calc.figure_polar, not an XY figure
        return render_polar_request(req, fmt=fmt, dpi=dpi)
    if req.plots2 is not None:  # the G15 plots
        return render_plots2_request(req, fmt=fmt, dpi=dpi)
    if req.facets:
        return _render_facets_bytes(req, _figure_series(req), dpi=dpi, fmt=fmt)
    with heavy_imports("quantized.calc.figure"):
        from quantized.calc.figure import render_figure

    resolved = _figure_series(req)
    kwargs = _flat_render_kwargs(req, resolved, dpi)
    return render_figure(resolved.x, resolved.series, fmt=fmt, **kwargs)


@router.post("/figure")
def export_figure(req: FigureRequest) -> Response:
    """Render the dataset (selected channels + log scales) to a publication
    figure: PDF / SVG (vector) or PNG / TIFF (raster, at ``dpi``). An
    optional ``facets`` list (F4.4) renders a faceted xy small-multiples grid
    instead of the flat single panel -- see ``FigureRequest.facets``'s own
    doc for the wire contract."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    try:
        with collect_figure_warnings() as notes, rasterized(req.rasterize_dense_markers):
            data = render_figure_request(req, fmt=req.fmt, dpi=req.dpi)
    except CALC_ERRORS_WITH_LOCK as exc:
        raise_calc_error(exc)
    headers = _attachment(_safe_name(req.filename, f".{req.fmt}"))
    if notes:
        # What the render could not honour (a missing font, an off-scale
        # reference line, a page too small for its labels) -- JSON, ASCII-
        # escaped so any font name survives an HTTP header.
        headers[FIGURE_WARNINGS_HEADER] = json.dumps(notes)
    return Response(content=data, media_type=_FIGURE_MIME[req.fmt], headers=headers)


@router.post("/figure-hitmap")
async def export_figure_hitmap(
    req: FigureRequest, request: Request, response: Response
) -> dict[str, Any]:
    """Preview render + element hit-map (gap #13): base64 PNG, per-artist
    pixel boxes (title/labels/legend/series/annotations), and the axes rect
    with data limits — the client hit-tests the preview and maps drags back
    to data coordinates. ``fmt`` is ignored (always PNG at ``dpi``).

    FU-facet-hitmap (closes the former R1/fix-round-3 gap): a facet-bound
    request (``req.facets`` set) renders the SAME small-multiples grid
    ``/figure`` exports (via ``calc.figure_facets_map.render_facets_figure_map``,
    sharing ``_render_facets_bytes``'s own ``_figure_series``-derived label
    resolution below) and now returns REAL per-panel geometry: ``panels``
    (one axes entry per panel -- pixel rect + data limits + facet label,
    replacing the flat path's single ``axes`` dict, which is absent here)
    and ``elements`` tagged with a ``panel`` index (each panel's facet
    title, series lines, and -- since fix round 4 -- its legend, when that
    panel drew one). The whole-figure ``title``/``xlabel``/``ylabel`` are
    ALSO harvested (fix round 3), emitted with the flat path's own ids and
    no ``panel`` key, so they stay editable exactly as on a flat preview.
    See ``calc.figure_hitmap.collect_facet_map`` for exactly what is/isn't
    harvested and why (facets genuinely draw no annotation/reference-line/
    shape into a panel today, so there is nothing to harvest for those ids;
    a panel's series line and legend ARE harvested but gated client-side,
    since per-panel style edits aren't wired through the facet render path
    -- full per-panel drag-edit is still future work, not silently faked
    here). The flat (non-facet) response below is
    UNCHANGED -- still ``elements`` + a single ``axes`` dict, no ``panels``
    key at all.

    The Figure Builder's live preview: caches a posted ``dataset`` and echoes
    ``X-Dataset-Handle`` (the ``/api/plot/series`` contract), and skips the
    render (499) when the client aborted before it got the render lock."""
    return await run_watching_disconnect(request, partial(_figure_hitmap, req, response))


def _figure_hitmap(req: FigureRequest, response: Response, gone: threading.Event) -> dict[str, Any]:
    """``/figure-hitmap``'s sync body, run in the threadpool."""
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi))

    try:
        ds, handle = resolve_or_409(req)
        if handle is not None:
            response.headers["X-Dataset-Handle"] = handle
        resolved = _figure_series(req, ds)
        with heavy_imports("quantized.calc.figure"):
            from quantized.calc.figure import render_figure_map
        with acquire_render_lock():
            if gone.is_set():
                raise HTTPException(status_code=499, detail="client_disconnected")
            if req.facets:
                return _render_facets_map(req, resolved, dpi=dpi)
            kwargs = _flat_render_kwargs(req, resolved, dpi)
            with collect_figure_warnings() as notes:
                out = render_figure_map(resolved.x, resolved.series, **kwargs)
            return {**out, "warnings": notes}
    except CALC_ERRORS_WITH_LOCK as exc:
        raise_calc_error(exc)
