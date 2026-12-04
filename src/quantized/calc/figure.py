"""Publication figure rendering via matplotlib. Pure layer: data in -> bytes.

Renders a clean publication-style figure (white background, vector by default)
to PDF / SVG (vector) or PNG / TIFF (raster, at a chosen DPI). Server-side so the
browser gets a real vector file — the architecture's vector-by-default export
preference; raster formats are available for journals that demand them. TIFF
output goes through Pillow (a matplotlib dependency). matplotlib is imported here
only (the heavy import is lazy at the route boundary).
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.axis_style import apply_axis_style
from quantized.calc.axis_x_breaks import drawn_x, set_x_rows
from quantized.calc.figure_axes_late import apply_late_layers
from quantized.calc.figure_bar_kinds import apply_axis_fills, apply_percent_limits
from quantized.calc.figure_bar_values import apply_bar_values
from quantized.calc.figure_colorscatter import MARKER_CODES as _MARKER
from quantized.calc.figure_colorscatter import (
    draw_color_scatter as _draw_color_scatter,
)
from quantized.calc.figure_dash import dash_linestyle
from quantized.calc.figure_fill_apply import apply_fill as _apply_fill
from quantized.calc.figure_fonts import effective_style, style_rc
from quantized.calc.figure_greyscale import apply_greyscale
from quantized.calc.figure_hitmap import collect_map as _collect_map_impl
from quantized.calc.figure_inset import apply_inset
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_layout import apply_figure_layout
from quantized.calc.figure_legend_order import (
    draw_legend,
    preset_legend_kwargs,
    tag_series_slots,
)
from quantized.calc.figure_origin_page import finish_origin, parse_origin_figure, prepare
from quantized.calc.figure_overrides import _apply_overrides, _validate_overrides
from quantized.calc.figure_paint_order import CurveOrder
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_scale import apply_axis_scale, resolve_axis_scale
from quantized.calc.figure_step import drawstyle as step_drawstyle
from quantized.calc.figure_styles import FigureStyle, figure_style
from quantized.calc.figure_symbol_kinds import asterisk_path
from quantized.calc.figure_ticks import apply_tick_formats, apply_tick_steps
from quantized.calc.figure_vectors import draw_vectors
from quantized.heavy_import import heavy_imports

from .figure_bars import stacked_series
from .figure_errorbars import apply_error_bars
from .figure_marks import (
    DropLine,
    apply_drop_lines,
    collect_drop,
    draw_marked_series,
    fill_xy,
    warn_marks_not_drawn,
)
from .figure_orient import TransposedAxes, oriented, validate_exchange

__all__ = ["draw_series_axes", "render_figure", "style_rc"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
_LINESTYLE = {"solid": "-", "dashed": "--", "dotted": ":", "none": "none"}
# `_MARKER` (MarkerShape -> matplotlib code) lives in `calc.figure_colorscatter`,
# whose gradient branch draws the same glyphs.
_MIN_MARKER_PT = 2.0  # mirrors the canvas' MIN_MARKER_PX (lib/markers.ts)


def _plot_kwargs(
    default_lw: float, default_marker_size: float, spec: Mapping[str, Any] | None
) -> dict[str, Any]:
    """Translate a per-series style spec (color/width/line/marker[/marker_size]
    /step) into matplotlib ``plot`` kwargs, so the export matches the
    on-screen styling. ``default_marker_size`` is the active preset's
    calibrated marker size, used only when a marker is requested without an
    explicit per-series size. An unrecognized ``step``/``line`` value is
    silently ignored (no ``drawstyle``/``linestyle`` key added) rather than
    raising -- same degrade-gracefully contract as every other style field
    here (see ``calc.plotting.resolve_style_channels``'s doc: "an export must
    never 500 on a bad style hint") -- ``marker_shape`` included."""
    kw: dict[str, Any] = {"linewidth": default_lw}
    if not spec:
        return kw
    if spec.get("color"):
        kw["color"] = spec["color"]
    width = spec.get("width")
    if width is not None:
        kw["linewidth"] = width
    if (dashes := dash_linestyle(spec, kw["linewidth"])) is not None:
        kw["linestyle"] = dashes  # newer kind, custom list, or Origin's lengths of dashed / dotted
    elif spec.get("line") in _LINESTYLE:
        kw["linestyle"] = _LINESTYLE[spec["line"]]
    if (ds := step_drawstyle(spec.get("step"))) is not None:
        kw["drawstyle"] = ds
    if spec.get("marker"):
        shape = spec.get("marker_shape")
        kw["marker"] = _MARKER.get(shape, "o") if isinstance(shape, str) else "o"
        if shape == "star":  # the canvas's asterisk, not matplotlib's "*" (item 55)
            kw["marker"] = asterisk_path()
        ms = spec.get("marker_size")
        kw["markersize"] = default_marker_size if ms is None else max(float(ms), _MIN_MARKER_PT)
        if spec.get("marker_fill") == "hollow":  # an open symbol (gap audit 2 #6)
            kw["markerfacecolor"] = "none"
    return kw


def draw_series_axes(
    fig: Any,
    ax: Any,
    xv: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    *,
    st: FigureStyle,
    ov: Mapping[str, Any],
    x_log: bool = False,
    y_log: bool = False,
    x_scale: str | None = None,
    y_scale: str | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    # MAIN_PLAN #36: per-series {x?: {plus, minus}, y?: {plus, minus}} error
    # spans: without them the export omits the bars the screen drew.
    error_spans: Sequence[Mapping[str, Any] | None] | None = None,
    x_fmt: Mapping[str, Any] | None = None,
    y_fmt: Mapping[str, Any] | None = None,
    x_step: float | None = None,
    y_step: float | None = None,
) -> list[Any]:
    """Plot ``series`` into an EXISTING Axes: lines, scales, labels, spines,
    legend, grid, and the per-figure override sweep (:func:`_apply_overrides`).
    Returns the per-series drawn artist (a ``Line2D`` normally, or a
    ``PathCollection`` for a colour-mapped-scatter series -- MAIN #14), in
    ``series`` order, for the figure-hitmap element collector
    (:func:`quantized.calc.figure_hitmap.collect_map`).

    The single per-axes rendering body, shared by the single-figure renderer
    (``_render_impl``) and the multi-panel page composer
    (``figure_page.render_figure_page``) so a panel on a page looks exactly
    like its single-figure export. Callers own the figure lifecycle (render
    scope, layout, savefig) and must have sanitized every
    user-supplied string through ``safe_mathtext_label`` already.

    ``x_scale``/``y_scale`` (MAIN #12: "linear"/"log"/"reciprocal") are the
    axis-scale source of truth when given; ``x_log``/``y_log`` are the
    back-compat fallback for a caller that only sets the boolean (see
    :func:`quantized.calc.figure_scale.resolve_axis_scale`).

    Per-series ``series_styles`` (MAIN #13/#14, resolved against the raw
    ``DataStruct`` by ``calc.plotting.resolve_style_channels`` -- this
    function only ever sees resolved values): ``fill: "under"`` or
    ``{"vs": <display index>}`` draws a translucent fill derived from the
    series' own colour (:func:`_apply_fill`); ``color_by: <array>`` replaces
    the normal line draw with a colour-mapped scatter + colourbar
    (:func:`_draw_color_scatter`) instead.

    ``x_fmt``/``y_fmt`` (MAIN #24: ``{"mode": "auto"|"fixed"|"sci"|"eng",
    "digits": n}``) are the tick-label number format, mirroring the screen's
    ``AxisFormat`` (see :func:`quantized.calc.figure_ticks.apply_tick_formats`);
    ``None``/``"auto"`` leaves matplotlib's own default formatter untouched.
    """
    artists: list[Any] = []
    drops: list[DropLine] = []
    ax = oriented(ax, series_styles, bool(ov.get("exchange_xy")))  # bars / exchange_xy
    resolved_x_scale = resolve_axis_scale(x_scale, x_log)
    resolved_y_scale = resolve_axis_scale(y_scale, y_log)
    plain = resolved_y_scale == "log"  # a 100 % stack cannot show 0 on a log axis
    series, series_styles = stacked_series(xv, series, series_styles, percent_ok=not plain)
    order = CurveOrder(ax)  # a later curve covers an earlier one, as on screen
    for i, (label, y) in enumerate(series):
        order.mark()
        spec = series_styles[i] if series_styles and i < len(series_styles) else None
        yv = np.asarray(y, dtype=float)
        if spec and spec.get("color_by") is not None:
            # fig.colorbar needs the real Axes: a turned plot swaps the data.
            turned = isinstance(ax, TransposedAxes)
            cx, cy = (yv, xv) if turned else (xv, yv)
            real = ax.real if turned else ax
            artists.append(_draw_color_scatter(fig, real, cx, cy, label, spec, st))
            collect_drop(drops, xv, yv, spec, spec.get("color") or "0.4")
            continue
        if spec and spec.get("vectors"):
            if isinstance(ax, TransposedAxes):  # a turned plot draws no arrows
                warn_marks_not_drawn([{"vectors": 1}], "exchanged X-Y plots")
                spec = {k: v for k, v in spec.items() if k != "vectors"}
            else:
                artists.append(draw_vectors(ax, xv, yv, label, spec, spec.get("color") or f"C{i}"))
                continue
        kw = _plot_kwargs(st.line_width, st.marker_size, spec)
        line, color = draw_marked_series(ax, xv, yv, label, kw, spec)
        collect_drop(drops, xv, yv, spec, color)
        _apply_fill(ax, *fill_xy(line, xv, yv, spec), series, i, spec, color)
        artists.append(line)
    order.close()  # the curves end here: the error bars below are not a curve's
    apply_error_bars(ax, xv, series, error_spans, artists, series_styles)
    order.apply()
    tag_series_slots(artists)  # the legend's waterfall row order (figure_legend_order)
    apply_axis_scale(ax, "x", resolved_x_scale)
    apply_axis_scale(ax, "y", resolved_y_scale)
    apply_tick_steps(ax, x_step, y_step, resolved_x_scale, resolved_y_scale)
    if x_fmt and x_fmt.get("breakLook"):  # a broken X axis is sized from the drawn rows
        set_x_rows(ax, drawn_x(xv, series, series_styles))
    apply_tick_formats(ax, x_fmt, y_fmt)
    if title:
        ax.set_title(title)
    if x_label:
        ax.set_xlabel(x_label)
    if y_label:
        ax.set_ylabel(y_label)
    if not st.box_on:
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)
    if len(series) > 1 and "legend" not in ov:
        # legend_location is a plain str (FigureStyle field); every preset's
        # value is one of matplotlib's accepted location strings.
        draw_legend(ax, ov, preset_legend_kwargs(st))
    if st.grid_alpha > 0:
        ax.grid(True, which="major", alpha=st.grid_alpha)
        ax.grid(True, which="minor", alpha=st.grid_alpha * 0.4)
    else:
        ax.grid(False, which="both")
    _apply_overrides(fig, ax, st, ov, n_series=len(series))
    # After the limits and the plot-wide grid, each of which these replace.
    apply_axis_style(ax, "x", x_fmt, side="bottom", grid_alpha=st.grid_alpha)
    apply_axis_style(ax, "y", y_fmt, side="left", grid_alpha=st.grid_alpha)
    apply_percent_limits(ax, ov, series_styles, resolved_y_scale)  # a 100 % stack runs 0 to 100
    apply_axis_fills(ax)  # a fill down to the axis or to a value needs the final limits
    apply_bar_values(ax)  # the value on each bar, where the limits are final
    apply_drop_lines(ax, drops)  # needs the final limits
    if ov.get("inset"):
        warn_marks_not_drawn(series_styles, "the inset", ("size_by", "drop_lines"))
    apply_inset(
        ax, artists, ov, resolved_x_scale, resolved_y_scale, st.grid_alpha, styles=series_styles
    )
    apply_late_layers(
        ax, xv, series, series_styles, ov, artists, resolved_x_scale, resolved_y_scale, y_fmt,
        error_spans, x_fmt,
    )
    return artists


def _render_impl(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    *,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    x_log: bool = False,
    y_log: bool = False,
    x_scale: str | None = None,
    y_scale: str | None = None,
    fmt: str = "pdf",
    style: str = "default",
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    error_spans: Sequence[Mapping[str, Any] | None] | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    # MAIN_PLAN #35: render onto a transparent canvas instead of the
    # preset's opaque background. Matters for pasting a figure onto a
    # coloured slide; ignored in practice by formats that have no alpha.
    transparent: bool = False,
    # P3.3 print-safe export mode: overrides every series' colour to a
    # position-based grey ramp and forces the dash/marker cycle (see
    # `calc.figure_greyscale`'s module doc) -- applied uniformly to this
    # function's own single-axes/y2/x-breaks paths (every one of them draws
    # through `_plot_kwargs` off the SAME `series_styles` list mutated just
    # below), so it also covers a `group_col`-resolved request (that path's
    # `series_styles` is `None`, which `apply_greyscale` treats as "no
    # explicit style on any series" and still ramps). Facets render through
    # a completely separate module (`calc.figure_facets`) that never reaches
    # `series_styles` at all -- this flag is a documented no-op there (see
    # `routes.export_figures_facets._render_facets_bytes`, which does not forward
    # it) rather than silently doing nothing while looking wired.
    greyscale: bool = False,
    overrides: Mapping[str, Any] | None = None,
    collect_map: bool = False,
    x_fmt: Mapping[str, Any] | None = None,
    y_fmt: Mapping[str, Any] | None = None,
    x_step: float | None = None,
    y_step: float | None = None,
    y2_mask: Sequence[bool] | None = None,
    y2_label: str = "",
    y2_scale: str | None = None,
    y2_fmt: Mapping[str, Any] | None = None,
    y2_step: float | None = None,
    extra_y: Sequence[Mapping[str, Any]] = (),  # Y3+ (gap audit 4 G11): calc.figure_multi_y
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    origin_page: Mapping[str, Any] | None = None,  # an Origin page's sizes: calc.figure_origin_page
) -> bytes | dict[str, Any]:
    """Render ``series`` (each ``(label, y)``) against ``x`` to image bytes.

    ``fmt`` is ``pdf`` / ``svg`` (vector) or ``png`` / ``tiff`` (raster, sized by
    ``dpi``). ``style`` names a publication preset (``aps`` / ``report`` / ``web``
    / …) that sets font, line width, figure geometry, grid, and legend; pass
    ``width_in`` / ``height_in`` to override the preset's size. ``dpi`` defaults
    to the preset's own calibrated resolution (e.g. ``aps`` / ``nature`` -> 600,
    matching journal raster requirements) when not given explicitly; pass a
    value to override it. ``title`` / ``x_label`` / ``y_label`` are optional
    (empty = omit). ``series_styles`` (aligned 1:1 with ``series``) carries
    per-series color/width/line/marker so the export matches the on-screen
    plot, plus MAIN #13's ``fill`` (translucent fill under/between curves —
    see :func:`_apply_fill`) and MAIN #14's ``color_by`` (colour-mapped
    scatter + colourbar, replacing the line entirely for that series — see
    :func:`_draw_color_scatter`); both expect values already resolved by
    ``calc.plotting.resolve_style_channels`` (a raw channel index never
    reaches this function). A legend is drawn only for multiple series, at
    the preset's ``legend_location``. ``overrides`` (gap #11 — every property
    UI-reachable) patches the preset per-figure: see :func:`_apply_overrides`;
    unknown keys are ignored, invalid values raise ``ValueError``. Raises
    ``ValueError`` on an unknown format or style. ``x_scale``/``y_scale``
    (MAIN #12) select linear/log/reciprocal; ``x_log``/``y_log`` are the
    back-compat boolean fallback (see :func:`draw_series_axes`'s doc).
    ``x_fmt``/``y_fmt`` (MAIN #24) are the tick-label number format -- see
    :func:`draw_series_axes`'s doc. ``y2_mask`` (parallel to ``series``,
    ``True`` marks a channel drawn on a secondary/right Y axis) dispatches to
    :func:`quantized.calc.figure_y2.render_with_secondary_axis` -- a real
    ``Axes.twinx()`` -- instead of ``draw_series_axes``'s single axes;
    ``None``/all-``False`` (the default) is today's single-axis behaviour,
    byte-identical. ``y2_label``/``y2_scale``/``y2_fmt``/``y2_step`` mirror
    their primary-axis counterparts but apply only to the secondary axis;
    a fixed secondary range rides ``overrides["y2_lim"]``; ``extra_y`` adds
    Y3, Y4, ... (see ``figure_y2.render_with_secondary_axis``'s doc). Neither
    is compatible with ``x_breaks`` (raises ``ValueError``) -- a broken figure
    has several axes already and gains no coherent secondary-axis meaning.
    ``greyscale`` (P3.3 print-safe export) rewrites ``series_styles`` via
    :func:`quantized.calc.figure_greyscale.apply_greyscale` before any of
    the branches below run -- see that function's doc for exactly what it
    overrides and what it deliberately leaves alone.
    """
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if greyscale:
        series_styles = apply_greyscale(series_styles, len(series))
    ov = dict(overrides or {})
    _validate_overrides(ov)
    validate_exchange(ov, x_fmt=x_fmt, y_fmt=y_fmt, y2_fmt=y2_fmt, extra_y=extra_y)
    # Typography overrides folded into the preset once (calc.figure_fonts):
    # every downstream reader of st's font/title/legend sizes agrees.
    st = effective_style(figure_style(style), ov)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    y2_mask_list = list(y2_mask) if y2_mask is not None else [False] * len(series)
    if len(y2_mask_list) != len(series):
        raise ValueError("y2_mask must have the same length as series")
    has_y2 = any(y2_mask_list) or bool(extra_y)

    # render_scope scopes typography to this render (see figure_fonts.style_rc) and holds
    # the process-wide render lock (see calc.figure_render).
    rc = style_rc(st, ov)
    figsize = (width_in or st.fig_width_in, height_in or st.fig_height_in)
    og = parse_origin_figure(origin_page)  # None: every plot that is not an Origin page
    pg = prepare(og, st, ov, series_styles, figsize[0]) if og else None
    if pg:
        st, ov, series_styles = pg.st, pg.ov, pg.styles
        rc = {**style_rc(st, ov), **pg.rc}

    xv: NDArray[np.float64] = np.asarray(x, dtype=float)
    x_breaks = ov.get("x_breaks")
    if has_y2 and x_breaks:
        which = "y2_keys" if any(y2_mask_list) else "y_axes"  # name what the request carried
        raise ValueError(f"{which} is not supported together with x_breaks")
    with render_scope(rc):
        # Rich-text labels (GOTO #5): valid $...$ mathtext passes through to
        # matplotlib untouched; INVALID mathtext is de-mathed here so it
        # renders literally instead of raising inside savefig (an export
        # must never 500). Inside render_scope (not before it, review fix):
        # every safe_mathtext_label trial-parse below reacquires the SAME
        # re-entrant RENDER_LOCK this scope already holds -- one real
        # acquire per render, not one per label. Sanitizing here also covers
        # the figure_break branch below, which receives these same strings.
        title = safe_mathtext_label(title)
        x_label = safe_mathtext_label(x_label)
        y_label = safe_mathtext_label(y_label)
        y2_label = safe_mathtext_label(y2_label)
        series = [(safe_mathtext_label(label), y) for label, y in series]
        # Manual axis breaks (gap #21): a distinct, twinned-panel rendering
        # path — not compatible with the hit-map collector (collect_map is
        # figure-hitmap's single-axes pixel harvesting) or the full
        # `_apply_overrides` sweep (legend/spines/limits/margins apply to a
        # SINGLE axes; a broken figure has several). Breaks render the plot +
        # title/labels/basic legend/grid honestly; other overrides are simply
        # not applied together with x_breaks in this pass.
        if x_breaks and not collect_map:
            # Lazy import: split out purely to stay under the 500-line ceiling.
            with heavy_imports("quantized.calc.figure_break"):
                from quantized.calc.figure_break import _visible_bounds, render_breaks_impl

            visible_breaks = [(float(b[0]), float(b[1])) for b in x_breaks]
            if len(_visible_bounds(xv, visible_breaks)) >= 2:
                return render_breaks_impl(
                    xv,
                    series,
                    breaks=visible_breaks,
                    x_log=x_log,
                    y_log=y_log,
                    x_scale=x_scale,
                    y_scale=y_scale,
                    title=title,
                    x_label=x_label,
                    y_label=y_label,
                    fmt=fmt,
                    st=st,
                    ov=ov,
                    transparent=transparent,
                    dpi=resolved_dpi,
                    figsize=figsize,
                    series_styles=series_styles,
                    error_spans=error_spans,
                    x_fmt=x_fmt,
                    y_fmt=y_fmt,
                    x_step=x_step,
                    y_step=y_step,
                )
        fig = new_figure(figsize=figsize)
        ax = fig.subplots()
        if has_y2:
            # Lazy import: mirrors figure_break's own lazy import above —
            # keeps this module's own top-level import list light, and
            # the twinx orchestration out of the 500-line ceiling here.
            with heavy_imports("quantized.calc.figure_y2"):
                from quantized.calc.figure_y2 import render_with_secondary_axis

            artists = render_with_secondary_axis(
                fig, ax, xv, series, series_styles, y2_mask_list,
                st=st, ov=ov, x_log=x_log, y_log=y_log,
                x_scale=x_scale, y_scale=y_scale,
                title=title, x_label=x_label, y_label=y_label,
                x_fmt=x_fmt, y_fmt=y_fmt, x_step=x_step, y_step=y_step,
                y2_label=y2_label, y2_scale=y2_scale,
                y2_fmt=y2_fmt, y2_step=y2_step, error_spans=error_spans, extra_y=extra_y,
            )
        else:
            artists = draw_series_axes(
                fig,
                ax,
                xv,
                series,
                st=st,
                ov=ov,
                x_log=x_log,
                y_log=y_log,
                x_scale=x_scale,
                y_scale=y_scale,
                title=title,
                x_label=x_label,
                y_label=y_label,
                series_styles=series_styles,
                error_spans=error_spans,
                x_fmt=x_fmt,
                y_fmt=y_fmt,
                x_step=x_step,
                y_step=y_step,
            )
        if og and pg:
            finish_origin(fig, ax, og, pg)
        # Page margins are OUTER padding around a tight layout (calc.figure_layout).
        apply_figure_layout(fig, ov)
        if collect_map:
            return _collect_map_impl(
                fig,
                ax,
                series_artists=artists,
                dpi=resolved_dpi,
                x_scale=resolve_axis_scale(x_scale, x_log),
                y_scale=resolve_axis_scale(y_scale, y_log),
                transparent=transparent,
            )
        return savefig_bytes(
            fig, fmt, dpi=resolved_dpi, transparent=transparent, svg_text_as_paths=svg_text_as_paths
        )


def render_figure(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    **kwargs: Any,
) -> bytes:
    """Render ``series`` against ``x`` to image bytes (see ``_render_impl``)."""
    out = _render_impl(x, series, **kwargs)
    assert isinstance(out, bytes)
    return out


def render_figure_map(
    x: ArrayLike,
    series: Sequence[tuple[str, ArrayLike]],
    **kwargs: Any,
) -> dict[str, Any]:
    """Render a PNG AND its element hit-map (gap #13): base64 image + one
    pixel bounding box per interactive artist (title / axis labels / legend /
    series lines / annotations) + the axes rect with data limits, so the
    client can hit-test the preview and map pixels back to data coords."""
    kwargs.pop("fmt", None)
    out = _render_impl(x, series, fmt="png", collect_map=True, **kwargs)
    assert isinstance(out, dict)
    return out
