"""Figure-page export route (GOTO #4): N different plots -> ONE exported page.

Thin adapter over ``calc.figure_page``: validates the page spec (grid +
per-panel figure payloads -- each panel embeds the SAME payload shape
``POST /api/export/figure`` takes), resolves every panel's dataset/channels
through the shared ``_figure_series`` helper, and hands plain dataclasses to
the pure composer. Vector formats (PDF/SVG) are the default export
convention; PNG/TIFF raster at a clamped DPI (the low-DPI PNG render is also
the composer UI's preview image). All layout/label validation lives in calc
-- a ``ValueError`` maps to 422 here, never a 500. Split into its own router
file (rather than joining ``routes/export_figures.py``) to respect the
500-line module ceiling.
"""

from __future__ import annotations

import json
from dataclasses import replace
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field, model_validator

from quantized.calc.figure_warnings import collect_figure_warnings
from quantized.heavy_import import heavy_imports
from quantized.routes._errors import CALC_ERRORS_WITH_LOCK, raise_calc_error
from quantized.routes._export_common import (
    _DPI_MAX,
    _DPI_MIN,
    _FIGURE_MIME,
    FigureInches,
    _attachment,
    _safe_name,
)
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes.export_figures import FIGURE_WARNINGS_HEADER, FigureRequest, _figure_series
from quantized.routes.export_figures_axis_titles import facet_overrides, request_overrides
from quantized.routes.export_figures_facets import _facet_panels
from quantized.routes.export_figures_multi_y import refuse_multi_y
from quantized.routes.export_figures_schema import (
    SVG_TEXT_AS_PATHS_DOC,
    _x_tick_fmt,
    _y_tick_fmt,
)
from quantized.routes.export_figures_tickfmt import secondary_tick_fmt
from quantized.routes.export_statplots import StatplotFigureRequest
from quantized.routes.export_statplots_page import statplot_panel_args

router = APIRouter(prefix="/api/export", tags=["export"], route_class=OffloopJSONRoute)

# V5 (fix round 2, F4.4 follow-up): the ONLY override keys the facet
# sub-grid renderer actually consumes -- calc.figure_facets.draw_facet_grid
# applies x_lim/grid/spines per sub-panel (apply_axis_shape_overrides,
# lim_keys=("x_lim",)) and nothing else (no y_lim, legend, annotations, ref
# lines, region shades, or margins -- see calc.figure_facets.
# render_facets_figure's own `overrides` doc). Routing the FULL nested-
# figure overrides dict onto PagePanel.overrides would send a facet panel
# through _validate_panel_overrides, which rejects x_breaks/margins as
# page-incompatible -- correct for an ORDINARY panel (whose overrides truly
# apply to a single Axes this composer owns), but wrong for a facet panel:
# pre-diff, a facet export's overrides went through the standalone path's
# generic _validate_overrides only, which accepts-and-silently-ignores any
# key the facet renderer doesn't consume. A well-formed margins/x_breaks
# override on a facet panel must still 200 (silently unused), matching that
# pre-existing contract -- only genuinely malformed shapes still 422 (the
# full dict is still shape-checked below via _validate_overrides).
_FACET_OVERRIDE_KEYS = ("x_lim", "grid", "spines", "text_fonts")


class PageLabelSpec(BaseModel):
    text: str
    u: float
    v: float
    # Origin's size (points of its page) and colour (calc.figure_page_labels), when stated.
    pt: float | None = None
    color: str | None = None


class PanelTitleSpec(BaseModel):
    """The title Origin shows over this panel (calc.figure_page_panel_titles): its text, its size
    and Origin's tick size in points of Origin's page. ``held``: the user placed the panel, so the
    page may not lower its frame to make room."""

    text: str = Field(max_length=2000)
    pt: float | None = Field(default=None, gt=0)
    tick: float | None = Field(default=None, gt=0)
    held: bool = False


class PanelFrameSpec(BaseModel):
    """A frame of its own round a panel's plot area (calc.figure_page_polish.draw_panel_frame)."""

    color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    width_pt: float = Field(default=1.0, gt=0, le=12)


class OriginPageSpec(BaseModel):
    """The extent of an imported Origin page this export reproduces (calc.figure_page_scale): its
    width in inches on Origin's page and its share of the export's width (1 = the whole page)."""

    ref_width_in: float = Field(gt=0, le=1000)
    ref_frac: float = Field(default=1.0, gt=0, le=1)


class PagePanelSpec(BaseModel):
    """One panel: a single-figure export payload plus its grid placement.
    The nested figure's own ``fmt`` / ``style`` / ``dpi`` / ``filename`` are
    ignored -- those are page-level decisions. ``greyscale`` is the one
    exception (P3.3 review F1): honored PER PANEL, not ignored -- a page can
    mix a greyscale panel next to a coloured one, so it stays a per-figure
    choice even embedded in a page (see calc.figure_page.PagePanel.greyscale's
    own doc). No-op on a faceted panel, same as the standalone ``/figure``
    route (FigureRequest.greyscale's own doc)."""

    figure: FigureRequest | None = None
    # A statistics panel (F-564): the request the full-page Statistics view sends for its export,
    # drawn in this panel's axes instead of a figure. Exactly one of `figure` and `stat`.
    stat: StatplotFigureRequest | None = None
    # A snapshot picture or values table (calc.figure_page_block): content in the request, labelled
    # by its own caption. Exactly one of `figure`, `stat` and `block`.
    block: PageBlockSpec | None = None
    row: int
    col: int
    row_span: int = 1
    col_span: int = 1
    # None = auto label from row-major placement order ("(a)", "(b)", ...);
    # "" = no label on this panel only.
    label: str | None = None
    # Per-panel title override; None = the nested figure payload's own title.
    title: str | None = None
    # #54 residual: page-normalized (x, y, w, h), TOP-LEFT origin -- when
    # EVERY panel on the page sets this, the composer places panels at their
    # true page coordinates instead of row/col (see calc.figure_page). None
    # (the default) keeps the grid path byte-identical; row/col are then
    # still required by this schema but unused.
    page_rect: tuple[float, float, float, float] | None = None
    # page_rect is the box the app gave this panel (the user never moved it): a free page may pull
    # its frame in so its numbers and titles fit (calc.figure_page_text_fit). False = placed: kept.
    rect_auto: bool = False
    # Link GROUPS (calc.figure_page_layout.group_share_targets): panels naming the same group
    # share that axis. None = none; the page-wide link_x / link_y below is one group of all.
    link_x: str | None = Field(default=None, pattern=r"^[A-Z]$")
    link_y: str | None = Field(default=None, pattern=r"^[A-Z]$")
    # The x axis is shared with the panel below (the screen's `suppressedXIndices`): no x numbers
    # and no x title. Sent by the frontend from that same function. False = drawn, as before.
    hide_x: bool = False
    # Origin page labels pinned to this panel (calc.figure_page_labels): the corner as fractions of
    # the panel's frame. Empty = none, byte-identical to before.
    page_labels: list[PageLabelSpec] = []
    # The panel's own title, on a page whose panels all carry a page_rect; None = none.
    panel_title: PanelTitleSpec | None = None
    # Printed under a plot panel (a result chart's snapshot label); blocks carry their own caption.
    caption: str = Field(default="", max_length=300)
    # Origin's font sizes in points of its page (x_title, y_title, y2_title, legend, tick): drawn
    # times the page's scale when the request has `origin_page` (calc.figure_page_scale).
    origin_text: dict[str, float] | None = None
    # A frame of its own round the plot area; None = none, byte-identical to before.
    frame: PanelFrameSpec | None = None

    @model_validator(mode="before")
    @classmethod
    def _stat_panel_has_no_figure(cls, data: Any) -> Any:
        """The typed client sends a figure with no data (`{}`, or `{greyscale: true}` after the grey
        choice) beside `stat`, its panel type needing one: that placeholder is dropped, so "exactly
        one of the two" below judges what was meant."""
        fig = data.get("figure") if isinstance(data, dict) else None
        other = isinstance(data, dict) and (data.get("stat") or data.get("block")) is not None
        if other and isinstance(data, dict) and isinstance(fig, dict):
            if not fig.get("dataset") and not fig.get("dataset_handle"):
                return {k: v for k, v in data.items() if k != "figure"}
        return data

    @model_validator(mode="after")
    def _one_kind_of_panel(self) -> PagePanelSpec:
        if sum(x is not None for x in (self.figure, self.stat, self.block)) != 1:
            raise ValueError("a panel carries exactly one of `figure`, `stat` and `block`")
        return self


class PageBlockSpec(BaseModel):
    """A picture snapshot (`png`, base64) or a values table (`rows` of text), with the caption that
    labels it as a snapshot. Bounds and kinds are checked by calc.figure_page_block."""

    kind: Literal["picture", "table"]
    png: str | None = Field(default=None, max_length=17_000_000)
    rows: list[list[str]] | None = Field(default=None, max_length=60)
    header: bool = True
    caption: str = Field(default="", max_length=300)


class FigurePageRequest(BaseModel):
    rows: int
    cols: int
    panels: list[PagePanelSpec]
    fmt: str = "pdf"  # vector by default (the architecture's export preference)
    style: str = "default"  # publication preset, applied page-wide
    dpi: int | None = None  # None = the preset's calibrated dpi
    # Page size overrides (inches). None = the preset's journal-column width
    # (aps ~3.39 in single / aps_double ~7.0 in double column), with height
    # keeping each grid cell at the preset's own aspect ratio.
    width_in: FigureInches | None = None
    height_in: FigureInches | None = None
    label_format: str = "(a)"  # (a) | a) | a. | (A) | A) | A. | none
    label_pos: str = "nw"  # nw | ne | outside
    filename: str = "figure_page"
    # F3.5 layout controls (calc.figure_page_layout) -- all default to
    # today's exact rendering (byte-identical when omitted).
    row_gap: float | None = None
    col_gap: float | None = None
    link_x: bool = False
    link_y: bool = False
    align_labels: bool = False
    # Optional page options (off = today's page): see calc.figure_page_shared.
    shared_axes: bool = False
    page_legend: bool = False
    resize_mode: str = "constrained"  # constrained | tight | none
    svg_text_as_paths: bool = Field(default=False, description=SVG_TEXT_AS_PATHS_DOC)
    # The Stage's per-channel stack (one column, x on the bottom panel only).
    stack: bool = False
    # Imported Origin page: every size that is Origin's is drawn at its points times
    # width / true width (calc.figure_page_scale). None = a page that is not Origin's, as before.
    origin_page: OriginPageSpec | None = None
    # The page's background colour, `#rrggbb`; None = the figure's own, as before.
    background: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")


@router.post("/figure-page")
def export_figure_page(req: FigurePageRequest) -> Response:
    """Compose the panels onto one page (rows x cols grid, optional spans,
    journal panel labels) and render server-side: PDF / SVG (vector) or
    PNG / TIFF (raster at ``dpi``) -- the multi-panel "Figure 1(a)-(d)"
    workflow with zero external post-processing."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    # Lazy import: matplotlib is heavy — only pay it when a page is exported.
    with heavy_imports("quantized.calc.figure_overrides", "quantized.calc.figure_page"):
        from quantized.calc.figure_overrides import _validate_overrides
        from quantized.calc.figure_page import PagePanel, render_figure_page

    try:
        panels = []
        for spec in req.panels:
            if spec.block is not None:  # a snapshot picture or values table
                panels.append(
                    PagePanel(
                        x=[], series=(), row=spec.row, col=spec.col, row_span=spec.row_span,
                        col_span=spec.col_span, label=spec.label, page_rect=spec.page_rect,
                        title=spec.title or "", block=spec.block.model_dump(),
                    )
                )
                continue
            if spec.stat is not None:  # a statistics panel: no figure, the statplot request
                panels.append(
                    PagePanel(
                        x=[], series=(), row=spec.row, col=spec.col, row_span=spec.row_span,
                        col_span=spec.col_span, label=spec.label, page_rect=spec.page_rect,
                        rect_auto=spec.rect_auto, hide_x=spec.hide_x, origin_text=spec.origin_text,
                        frame=spec.frame.model_dump() if spec.frame else None,
                        page_labels=[lb.model_dump(exclude_none=True) for lb in spec.page_labels]
                        or None,
                        stat=statplot_panel_args(spec.stat, spec.title),
                    )
                )
                continue
            assert spec.figure is not None
            f = spec.figure
            refuse_multi_y(f, "a figure-page panel")  # its renderer has no Y3+ axes
            panel_title = spec.title if spec.title is not None else f.title
            if f.facets:
                # F4.4 follow-up (2026-08-24): a faceted panel renders as a
                # REAL VECTOR sub-grid inside its page cell (calc.figure_
                # page_facets.draw_facet_panel_cell) instead of a pre-
                # rendered raster embed -- reshape via the SAME helper
                # `/figure`'s facet branch uses (`_facet_panels`) so this
                # route can never drift on how a facet panel's wire payload
                # turns into panel dicts. `_figure_series` still resolves
                # just the axis labels (C4 -- "explicit override, else
                # derive from the dataset"); `resolved.x`/`resolved.series`
                # are discarded, matching the standalone facet branch.
                resolved = _figure_series(f)
                # V5 (fix round 2): shape-validate the FULL overrides dict
                # (a malformed x_lim/legend/etc still 422s) but forward only
                # the narrow subset the facet renderer actually consumes --
                # see _FACET_OVERRIDE_KEYS' own doc for why the full dict
                # can't go straight onto PagePanel.overrides here.
                full_ov = dict(facet_overrides(f) or {})  # + the legend / plot-title fonts
                _validate_overrides(full_ov)
                facet_ov = {k: full_ov[k] for k in _FACET_OVERRIDE_KEYS if k in full_ov}
                panels.append(
                    PagePanel(
                        x=[], series=(),  # unused -- the facet sub-grid draws p.facets instead
                        row=spec.row, col=spec.col,
                        row_span=spec.row_span, col_span=spec.col_span,
                        title=panel_title,
                        x_label=resolved.x_label,
                        y_label=resolved.y_label,
                        x_log=f.x_log, y_log=f.y_log,
                        x_scale=f.x_scale, y_scale=f.y_scale,
                        x_fmt=_x_tick_fmt(f.x_fmt, resolved), y_fmt=_y_tick_fmt(f.y_fmt, resolved),
                        overrides=facet_ov,
                        label=spec.label, page_rect=spec.page_rect,
                        facets=_facet_panels(f),
                        greyscale=f.greyscale,  # U2: facets grey too
                    )
                )
                continue
            resolved = _figure_series(f)
            panels.append(
                PagePanel(
                    x=resolved.x,
                    series=resolved.series,
                    row=spec.row,
                    col=spec.col,
                    row_span=spec.row_span,
                    col_span=spec.col_span,
                    title=panel_title,
                    x_label=resolved.x_label,
                    y_label=resolved.y_label,
                    x_log=f.x_log,
                    y_log=f.y_log,
                    x_scale=f.x_scale,
                    y_scale=f.y_scale,
                    x_fmt=_x_tick_fmt(f.x_fmt, resolved),
                    y_fmt=_y_tick_fmt(f.y_fmt, resolved),  # a date Y reads as one, as on screen
                    x_step=f.x_step,
                    y_step=f.y_step,
                    series_styles=resolved.styles,
                    overrides=request_overrides(f),  # + the axis-title Format/drag
                    label=spec.label,
                    page_rect=spec.page_rect,
                    rect_auto=spec.rect_auto,
                    # GUI_INTERACTION #12 slice 4c: a page panel with a
                    # secondary axis (`y2_keys`) now threads through to a
                    # real `Axes.twinx()` (calc.figure_page._draw_panel),
                    # the same as the single-figure `/figure` route already
                    # does -- see calc.figure_y2's module doc. None/all-False
                    # `y2_mask` (the vast majority of panels) is today's
                    # single-axis behaviour, byte-identical.
                    y2_mask=resolved.y2_mask,
                    y2_label=resolved.y2_label,
                    y2_scale=f.y2_scale,
                    y2_fmt=secondary_tick_fmt(f.y2_fmt, resolved.secondary.y2),
                    y2_step=f.y2_step,
                    error_spans=resolved.error_spans,
                    # V6 (P3.3 review F1): PER-PANEL, since a page can mix a
                    # greyscale panel next to a coloured one -- see
                    # calc.figure_page.PagePanel.greyscale's own doc (the
                    # facet branch above sets it as well, since U2).
                    greyscale=f.greyscale,
                    hide_x=spec.hide_x,
                    page_labels=[lb.model_dump(exclude_none=True) for lb in spec.page_labels]
                    or None,
                    origin_text=spec.origin_text,
                    frame=spec.frame.model_dump() if spec.frame else None,
                    caption=spec.caption,
                )
            )
        panels = [
            replace(
                p, link_x=spec.link_x, link_y=spec.link_y,
                panel_title=spec.panel_title.model_dump() if spec.panel_title else None,
            )
            for p, spec in zip(panels, req.panels, strict=True)
        ]
        with collect_figure_warnings() as notes:
            data = render_figure_page(
                panels,
                rows=req.rows,
                cols=req.cols,
                fmt=req.fmt,
                style=req.style,
                width_in=req.width_in,
                height_in=req.height_in,
                dpi=dpi,
                label_format=req.label_format,
                label_pos=req.label_pos,
                row_gap=req.row_gap,
                col_gap=req.col_gap,
                link_x=req.link_x,
                link_y=req.link_y,
                align_labels=req.align_labels,
                shared_axes=req.shared_axes,
                page_legend=req.page_legend,
                resize_mode=req.resize_mode,
                svg_text_as_paths=req.svg_text_as_paths,
                stack=req.stack,
                origin_page=req.origin_page.model_dump() if req.origin_page else None,
                background=req.background,
            )
    except CALC_ERRORS_WITH_LOCK as exc:
        raise_calc_error(exc)
    headers = _attachment(_safe_name(req.filename, f".{req.fmt}"))
    if notes:  # what the render could not honour, as the single-figure route says it
        headers[FIGURE_WARNINGS_HEADER] = json.dumps(notes)
    return Response(content=data, media_type=_FIGURE_MIME[req.fmt], headers=headers)
