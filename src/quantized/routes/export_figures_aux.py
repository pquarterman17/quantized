"""Specialized figure export routes: map/corner/ternary/field/pie.

Split into its own router file (rather than joining
``routes/export_figures.py``) purely to keep that file under the 500-line
god-module ceiling — it grew past 500 once the y2 (secondary-axis) fields
landed on ``FigureRequest`` (the same reason ``export_page.py`` was split
out earlier). These four routes are self-contained: no shared helper with
``export_figures.py``'s ``_figure_series``/``_tick_fmt`` (they don't take a
``dataset`` + channel picks, unlike the basic figure/statplot/categorical
routes that stayed). (``routes/export_facets.py`` -- once also named
here -- was deleted in the fix-round-3 cleanup: a shadow duplicate of
``export_figures.py``'s ``FigureRequest.facets`` branch with zero frontend
consumers.)

Wraps ``calc.figure_map`` (gridded 2-D heatmap/contour/surface),
``calc.figure_corner`` (posterior/bootstrap pairs plots), ``calc.figure_ternary``
(3-component compositions), and ``calc.figure_field`` (quiver/streamline vector
fields). Output formats: PDF/SVG/PNG/TIFF. No formatting logic here — renderers
own it. Filenames are sanitized before reaching the Content-Disposition header.
"""

from __future__ import annotations

import json
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from quantized.calc.figure_warnings import collect_figure_warnings
from quantized.heavy_import import heavy_imports
from quantized.routes._errors import call_calc
from quantized.routes._export_common import (
    _DPI_MAX,
    _DPI_MIN,
    _FIGURE_MIME,
    _attachment,
    _safe_name,
)
from quantized.routes.export_map_look import MapLookStyle
from quantized.routes.export_map_page import MapPageStyle

router = APIRouter(prefix="/api/export", tags=["export"])

_MAX_POINTS = 1_000_000  # a request body bound; calc samples a 3-D scatter further
_MAX_CURVES = 500
_MAX_POLYGON = 10_000  # polygon ROI vertices
_MAX_NATIVE_AXIS = 1000  # a lattice whose cells could ever hold a label
_MAX_INCHES = 40.0  # figure size bound: 200 in x 200 in at 600 dpi was a 500


class MapLabel(BaseModel):
    """A text label pinned to a map data coordinate (MapStage's annotations)."""

    x: float
    y: float
    text: str


class MapNativeCells(BaseModel):
    """The MEASURED cells of a map: a ``(ny, nx)`` lattice of raw values over
    ascending axes, which may be far coarser than the displayed ``z_grid``."""

    x_axis: list[float] = Field(min_length=2, max_length=_MAX_NATIVE_AXIS)
    y_axis: list[float] = Field(min_length=2, max_length=_MAX_NATIVE_AXIS)
    values: list[list[float | None]]


class MapCellLabels(BaseModel):
    """Print each cell's value on a 2-D grid map (``calc.figure_cell_labels``)."""

    format: Literal["general", "fixed", "scientific"] = "general"
    precision: int = Field(default=3, ge=0, le=8)
    # The raw values to print, when ``z_grid`` is not them (clamped by colour
    # limits, or log10-ed under a log colour scale).
    values: list[list[float | None]] | None = None
    # Label the measured cells instead of the displayed grid's (``values`` is then unused).
    native: MapNativeCells | None = None
    # an imported page's frame: the end cells are whole (calc.cell_labels._cell_bounds)
    outer: bool = False


class MapScaleBar(BaseModel):
    """A scale bar in the map's X data units (``calc.figure_map_scalebar``)."""

    # None: a round number near 20 % of the axis
    length: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    label: str | None = Field(default=None, max_length=80)  # None: the length and unit
    unit: str = Field(default="", max_length=40)  # the X axis' unit, for the automatic label
    corner: Literal["bl", "br", "tl", "tr"] = "br"
    color: str = Field(default="#ffffff", pattern=r"^#[0-9a-fA-F]{6}$")


class MapCurve(BaseModel):
    """One separate curve of a 3-D waterfall: points in ORIGINAL order, drawn at
    ``depth`` along the third axis (no union, no sort)."""

    x: list[float] = Field(max_length=_MAX_POINTS)
    z: list[float] = Field(max_length=_MAX_POINTS)
    depth: float


_EXT_KINDS = ("bars3d", "vectors3d", "scatter3d")
_EXT_FIELDS = {
    "bar_width", "bar_depth", "bar_base", "bar_color",
    "vec_dx", "vec_dy", "vec_dz", "vec_form", "vec_scale", "vec_head", "vec_color",
    "vec_by_length", "bar_cval", "bar_cval_label", "bar_group", "bar_group_names",
    "bar_group_label",
    "bar_abs", "bar_abs_w", "bar_abs_d", "bar_grouped",
    "vec_cval", "vec_cval_label", "vec_group", "vec_group_names", "vec_group_label",
    "sc_err_caps",
    "sc_color", "sc_color_label", "sc_size", "sc_group", "sc_group_names", "sc_group_label",
    "sc_err_x", "sc_err_y", "sc_err_z", "wall_xy", "wall_xz", "wall_yz",
}


class MapFigureRequest(BaseModel):
    x_axis: list[float] = Field(default=[], max_length=_MAX_POINTS)
    y_axis: list[float] = Field(default=[], max_length=_MAX_POINTS)
    # (ny, nx), NaN allowed for gaps -- required when contour_source="grid".
    # A JSON null cell is a gap too (-> NaN in calc's float asarray): that is
    # how /api/plot/map serves hull gaps, so MapStage's vector export posts
    # the on-screen grid unchanged.
    z_grid: list[list[float | None]] | None = None
    # Scattered per-point z, same length as x_axis/y_axis -- required when
    # contour_source="points" (gap #17 tri-contour: the RSM cloud shape,
    # never regridded).
    z_values: list[float] | None = Field(default=None, max_length=_MAX_POINTS)
    # contour_source="curves" (kind waterfall): separate polylines, see MapCurve.
    curves: list[MapCurve] | None = Field(default=None, max_length=_MAX_CURVES)
    contour_source: str = "grid"  # grid (z_grid) | points (x_axis/y_axis/z_values cloud)
    # PRIMARY_SOFTWARE_AUDIT_PLAN P3.3 review (F1): deliberately NO
    # `greyscale` field on this request, for every `kind` including
    # `waterfall` -- unlike FigureRequest's categorical per-series palette,
    # every kind here (contourf/contour/heatmap/surface/scatter3d/waterfall)
    # colours by a CONTINUOUS z-value through `cmap` below, the same
    # "colour IS the plotted quantity" case `calc.figure_greyscale.
    # apply_greyscale` already leaves untouched for a `color_by` scatter --
    # there is no categorical palette here for a print-safe grey ramp to
    # replace. An unrecognized `greyscale` key sent to this route is simply
    # ignored (pydantic's default `extra="ignore"`), not silently "wired but
    # inert" the way FigureRequest.greyscale was on the page route before
    # that fix -- there was never a field here to wire in the first place.
    kind: str = "contourf"  # contourf|contour|heatmap|surface|scatter3d|waterfall|bars3d|vectors3d
    fmt: str = "pdf"
    style: str = "default"
    # None (default) resolves to the style preset's calibrated dpi, matching
    # calc.figure's resolved_dpi convention (see corner/ternary/field siblings).
    dpi: int | None = None
    cmap: str = "viridis"
    levels: int | list[float] = 12
    level_scale: str = "linear"  # linear|log
    # [lo, hi] colour range (MapStage's explicit colour limits, in z_grid's
    # units); None = the data's own extent. See calc.figure_map.render_map_figure.
    z_limits: list[float] | None = None
    # z_grid holds log10 of the quantity (MapStage's log colour scale): the
    # colour bar labels its decades by value, as the canvas does.
    colorbar_log10: bool = False
    # One data unit per unit on both axes: the canvas letterboxes a map whose
    # axes share a physical unit (Qx/Qz, frontend lib/mapAspect.ts) this way.
    equal_aspect: bool = False
    # The map's committed slices ([x0, y0, x1, y1] each) and text labels, in
    # data coordinates -- drawn on the map as on screen (MapSliceOverlay).
    lines: list[list[float]] | None = None
    labels: list[MapLabel] | None = None
    cell_labels: MapCellLabels | None = None
    scale_bar: MapScaleBar | None = None
    # The polygon ROI's outline: [x, y] vertices in data coordinates (calc.map_polygon).
    polygon: list[list[float]] | None = Field(default=None, max_length=_MAX_POLYGON)
    page: MapPageStyle | None = None  # an imported Origin page's own look (calc.figure_map_page)
    look: MapLookStyle | None = None  # the map's own colours and colour bar (calc.figure_map_look)
    label_contours: bool = True
    colorbar: bool = True
    title: str = ""
    x_label: str = ""
    y_label: str = ""
    z_label: str = ""
    width_in: float | None = Field(default=None, gt=0, le=_MAX_INCHES)
    height_in: float | None = Field(default=None, gt=0, le=_MAX_INCHES)
    view_elev: float = 30.0
    view_azim: float = -60.0
    # The interactive 3-D view's magnification (calc.figure_map3d.check_zoom).
    view_zoom: float = Field(default=1.0, ge=0.5, le=3.0)
    # scatter3d: a faint line from each point down to the lowest z.
    drop_lines: bool = False
    # 3-D waterfall of a grid: draw at most this many evenly stepped rows
    # (0 = every row).
    max_lines: int = Field(default=0, ge=0, le=1000)
    # bars3d (calc.figure_map3d_ext): footprint as a fraction of the position
    # spacing, the base level (None = 0) and a fixed #rrggbb colour (None = by height).
    bar_width: float = Field(default=0.8, gt=0, le=1)
    bar_depth: float = Field(default=0.8, gt=0, le=1)
    bar_base: float | None = None
    bar_color: str | None = Field(default=None, max_length=7)
    # vectors3d: tails are x_axis/y_axis/z_values (contour_source="points"); these
    # are the per-row deltas, or end points under vec_form="end".
    vec_dx: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    vec_dy: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    vec_dz: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    vec_form: Literal["delta", "end"] = "delta"
    vec_scale: float = Field(default=1.0, gt=0, le=1e12)
    vec_head: float = Field(default=0.2, gt=0, le=0.5)
    vec_color: str | None = Field(default=None, max_length=7)
    # Colour each vector by its length (data units) through the colormap, with a
    # colour bar; excludes vec_color (calc.figure_map3d_colour).
    vec_by_length: bool = False
    # bars3d: colour each bar from a column, one value per x_axis row (the bars
    # are the rows). bar_cval = numbers (colormap + colour bar), bar_group = an
    # index into bar_group_names (palette + legend). Exclusive with each other
    # and with bar_color.
    bar_cval: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    bar_cval_label: str = Field(default="", max_length=200)
    bar_group: list[int | None] | None = Field(default=None, max_length=_MAX_POINTS)
    bar_group_names: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=1001)
    bar_group_label: str = Field(default="", max_length=200)
    # bars3d layout (calc.figure_map3d_bar_layout): bar_abs sizes the bars in DATA units
    # (bar_abs_w along x, bar_abs_d along y; clamped to the spacing, refused when not
    # above 0); bar_grouped puts the categories (bar_group) of a position side by side.
    bar_abs: bool = False
    bar_abs_w: float | None = None
    bar_abs_d: float | None = None
    bar_grouped: bool = False
    # vectors3d: colour each arrow from a column, one value per x_axis row (like
    # bar_cval / bar_group): numbers get a colour bar, categories a legend. Exclusive
    # with each other, vec_by_length and vec_color.
    vec_cval: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    vec_cval_label: str = Field(default="", max_length=200)
    vec_group: list[int | None] | None = Field(default=None, max_length=_MAX_POINTS)
    vec_group_names: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=1001)
    vec_group_label: str = Field(default="", max_length=200)
    # scatter3d: a cap across each end of every drawn error bar.
    sc_err_caps: bool = False
    # scatter3d extras (calc.figure_map3d_scatter), one value per x_axis row:
    # colour / size / error columns, a group index into sc_group_names, and the
    # shadows of the points on the back panes. All off by default.
    sc_color: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    sc_color_label: str = Field(default="", max_length=200)
    sc_size: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    sc_group: list[int | None] | None = Field(default=None, max_length=_MAX_POINTS)
    sc_group_names: list[Annotated[str, Field(max_length=80)]] = Field(default=[], max_length=1001)
    sc_group_label: str = Field(default="", max_length=200)
    sc_err_x: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    sc_err_y: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    sc_err_z: list[float | None] | None = Field(default=None, max_length=_MAX_POINTS)
    wall_xy: bool = False
    wall_xz: bool = False
    wall_yz: bool = False
    # A footnote under the map (e.g. "Interpolated onto a regular grid"), so the
    # figure says what the screen badge says.
    note: str = ""
    filename: str = "map"


@router.post("/map-figure")
def export_map_figure(req: MapFigureRequest) -> Response:
    """Render a 2-D map to a publication figure: filled/line contour, heatmap,
    or static 3-D surface/scatter/waterfall (PDF/SVG/PNG/TIFF) — from either a
    regridded ``z_grid`` (``contour_source="grid"``, default) or a raw
    scattered ``(x_axis, y_axis, z_values)`` point cloud contoured straight
    off a Delaunay triangulation, no regridding (``contour_source="points"``,
    ``kind`` restricted to ``contour``/``contourf``)."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    with heavy_imports("quantized.calc.figure_map"):
        from quantized.calc.figure_map import render_map_figure  # lazy: matplotlib is heavy

    data = call_calc(render_map_figure,
        req.x_axis, req.y_axis, req.z_grid,
        contour_source=req.contour_source, z_values=req.z_values,
        kind=req.kind, fmt=req.fmt, style=req.style, dpi=dpi, cmap=req.cmap,
        levels=req.levels, level_scale=req.level_scale,
        label_contours=req.label_contours, colorbar=req.colorbar,
        title=req.title, x_label=req.x_label, y_label=req.y_label, z_label=req.z_label,
        width_in=req.width_in, height_in=req.height_in,
        view_elev=req.view_elev, view_azim=req.view_azim,
        view_zoom=req.view_zoom, drop_lines=req.drop_lines, z_limits=req.z_limits,
        equal_aspect=req.equal_aspect, note=req.note, lines=req.lines, max_lines=req.max_lines,
        curves=[c.model_dump() for c in req.curves] if req.curves else None,
        colorbar_log10=req.colorbar_log10,
        labels=[lab.model_dump() for lab in req.labels] if req.labels else None,
        cell_labels=req.cell_labels.model_dump() if req.cell_labels else None,
        scale_bar=req.scale_bar.model_dump() if req.scale_bar else None,
        polygon=req.polygon, page=req.page.model_dump() if req.page else None,
        look=req.look.model_dump() if req.look else None,
        ext=req.model_dump(include=_EXT_FIELDS) if req.kind in _EXT_KINDS else None,
    )
    return Response(
        content=data,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )


class CornerFigureRequest(BaseModel):
    samples: list[list[float]]  # (n_samples, n_params) joint parameter draws
    param_names: list[str]
    truths: list[float] | None = None  # reference value per parameter (e.g. the fit)
    fmt: str = "pdf"
    style: str = "default"
    # None (default) resolves to the style preset's calibrated dpi, matching
    # calc.figure's resolved_dpi convention — unlike its statplot/map
    # siblings above, which always pass an explicit dpi (a documented,
    # separately-tracked gap; GAP_TIER3_PLAN open question 2 follow-ups).
    dpi: int | None = None
    bins: str | int = "fd"
    title: str = ""
    width_in: float | None = None
    height_in: float | None = None
    filename: str = "corner"


@router.post("/corner-figure")
def export_corner_figure(req: CornerFigureRequest) -> Response:
    """Render a pairwise posterior/bootstrap corner (pairs) plot from posted
    joint parameter samples — e.g. ``/api/fitting/posterior``'s ``samples``
    or ``/api/fitting/bootstrap``'s ``boot_samples``
    (``return_samples: true``). Stateless: the client posts samples it
    already has; no fit is re-run server-side."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    with heavy_imports("quantized.calc.figure_corner"):
        from quantized.calc.figure_corner import render_corner_figure  # lazy: matplotlib is heavy

    img = call_calc(render_corner_figure,
        req.samples, req.param_names, truths=req.truths,
        title=req.title, fmt=req.fmt, style=req.style, dpi=dpi, bins=req.bins,
        width_in=req.width_in, height_in=req.height_in,
    )
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )


class TernaryFigureRequest(BaseModel):
    data: list[list[float]]  # (n, 3) composition array
    labels: tuple[str, str, str] = ("A", "B", "C")  # corner labels
    values: list[float] | None = None  # optional color values (length n)
    fmt: str = "pdf"
    style: str = "default"
    dpi: int | None = None
    marker_size: float | None = None
    title: str = ""
    filename: str = "ternary"
    # Composition map (plan item 21). "scatter" (the default) is the original
    # behaviour; "contour"/"heatmap" draw ``values`` (required) as Z over the
    # triangle -- ``calc.figure_ternary_field``.
    kind: Literal["scatter", "contour", "heatmap"] = "scatter"
    z_label: str = "Value"
    cmap: str = "viridis"
    levels: int = Field(default=8, ge=1, le=64)
    contour_lines: bool = True
    contour_labels: bool = False
    show_points: bool = True
    z_limits: tuple[float, float] | None = None
    heat_div: int = Field(default=24, ge=2, le=200)


@router.post("/ternary-figure")
def export_ternary_figure(req: TernaryFigureRequest) -> Response:
    """Render a ternary diagram (3-component composition scatter plot) to a
    publication figure (PDF/SVG/PNG/TIFF). Points are normalized so each row
    sums to 1; non-positive components raise 422 error."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    if req.kind != "scatter":
        return _ternary_field_response(req, dpi)
    with heavy_imports("quantized.calc.figure_ternary"):
        from quantized.calc.figure_ternary import render_ternary_figure  # lazy: matplotlib

    img = call_calc(render_ternary_figure,
        req.data, labels=req.labels, values=req.values,
        fmt=req.fmt, style=req.style, dpi=dpi, marker_size=req.marker_size,
        title=req.title,
    )
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )


def _ternary_field_response(req: TernaryFigureRequest, dpi: int | None) -> Response:
    """The composition-map branch of ``/ternary-figure`` (contour / heatmap)."""
    if req.values is None:
        raise HTTPException(
            status_code=422, detail=f"a {req.kind} map needs `values` (the Z column)"
        )
    with heavy_imports("quantized.calc.figure_ternary_field"):
        from quantized.calc.figure_ternary_field import (  # lazy: matplotlib
            render_ternary_field_figure,
        )

    with collect_figure_warnings() as notes:
        img = call_calc(render_ternary_field_figure,
            req.data, req.values, kind=req.kind, labels=req.labels,
            z_label=req.z_label, cmap=req.cmap, levels=req.levels,
            lines=req.contour_lines, line_labels=req.contour_labels,
            points=req.show_points, z_limits=req.z_limits, heat_div=req.heat_div,
            fmt=req.fmt, style=req.style, dpi=dpi, title=req.title,
        )
    headers = _attachment(_safe_name(req.filename, f".{req.fmt}"))
    if notes:
        headers["X-Figure-Warnings"] = json.dumps(notes)
    return Response(content=img, media_type=_FIGURE_MIME[req.fmt], headers=headers)


class FieldFigureRequest(BaseModel):
    x_axis: list[float]  # 1-D coordinate array
    y_axis: list[float]  # 1-D coordinate array
    u_grid: list[list[float]]  # (ny, nx) component grid
    v_grid: list[list[float]]  # (ny, nx) component grid
    kind: str = "quiver"  # quiver|streamline
    fmt: str = "pdf"
    style: str = "default"
    dpi: int | None = None
    title: str = ""
    x_label: str = ""
    y_label: str = ""
    filename: str = "field"


@router.post("/field-figure")
def export_field_figure(req: FieldFigureRequest) -> Response:
    """Render a vector field plot (quiver arrows or streamlines) to a
    publication figure (PDF/SVG/PNG/TIFF). u_grid and v_grid must have shape
    (len(y_axis), len(x_axis))."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    with heavy_imports("quantized.calc.figure_field"):
        from quantized.calc.figure_field import render_field_figure  # lazy: matplotlib

    img = call_calc(render_field_figure,
        req.x_axis, req.y_axis, req.u_grid, req.v_grid,
        kind=req.kind, fmt=req.fmt, style=req.style, dpi=dpi,
        title=req.title, x_label=req.x_label, y_label=req.y_label,
    )
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )


_PIE_MAX_RINGS = 64
_PIE_MAX_WEDGES = 2000  # = calc.figure_pie.MAX_PIE_WEDGES (calc checks the product)


class PieFigureRequest(BaseModel):
    # (n_rings, n_categories) wedge values, first ring innermost
    rings: list[Annotated[list[float], Field(max_length=_PIE_MAX_WEDGES)]] = Field(
        max_length=_PIE_MAX_RINGS
    )
    labels: list[str] = Field(max_length=_PIE_MAX_WEDGES)  # one per category (legend)
    hole: float = Field(0.0, ge=0.0, lt=1.0)  # hole radius / outer radius
    # per-category colours (the client's theme series tokens)
    colors: list[str] | None = Field(default=None, max_length=_PIE_MAX_WEDGES)
    fmt: str = "pdf"
    style: str = "default"
    dpi: int | None = None
    title: str = ""
    filename: str = "pie"


@router.post("/pie-figure")
def export_pie_figure(req: PieFigureRequest) -> Response:
    """Render a pie / (multi-ring) doughnut chart (PDF/SVG/PNG/TIFF): the pie
    workshop's preview and export, and an Origin pie / doughnut layer's
    publication path (``calc.figure_pie``)."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    with heavy_imports("quantized.calc.figure_pie"):
        from quantized.calc.figure_pie import render_pie_figure  # lazy: matplotlib

    img = call_calc(render_pie_figure,
        req.rings, req.labels, hole=req.hole, colors=req.colors,
        fmt=req.fmt, style=req.style, dpi=dpi, title=req.title,
    )
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )
