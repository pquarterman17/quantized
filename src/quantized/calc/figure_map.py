"""Publication rendering for 2-D maps: contour, filled contour, 3-D surface.

ORIGIN_GAP_PLAN #17 (filled/labeled contour, incl. the scattered tri-contour
remainder) + #19 (3-D static export). Pure layer: either a gridded map
(``x_axis``/``y_axis``/``z_grid``, the ``calc.map.MapData`` shape,
``contour_source="grid"``) or a raw scattered cloud (``x_axis``/``y_axis``/
``z_values`` all the same length -- the RSM point-cloud shape produced by
``io/_xrdml_scan.py``'s snapshot/coupled layouts, ``contour_source="points"``)
in -> image bytes out, via matplotlib (vector by default), matching
``calc.figure.render_figure``'s style/format/dpi/tick conventions so 1-D and
2-D exports share presets. 3-D (surface / scatter / waterfall) is the static
publication path; interactive 3-D is deferred (#22).
"""

from __future__ import annotations

import math
from collections.abc import Mapping, Sequence
from typing import Any

import matplotlib
import matplotlib.tri as mtri
import numpy as np
from mpl_toolkits.mplot3d import Axes3D  # noqa: F401  (registers the 3d projection)
from numpy.typing import ArrayLike, NDArray

from quantized.calc.figure_cell_labels import check_cell_labels, draw_cell_labels
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_map3d import (
    MAX_SCATTER_POINTS,
    check_angles,
    check_curve_inputs,
    check_extent,
    check_grid_3d,
    check_zoom,
    decimate,
    draw_curves,
    draw_drop_lines,
    draw_surface,
    parse_curves,
    set_log_zticks,
    set_view,
    step_rows,
)
from quantized.calc.figure_map3d_ext import EXT_3D_KINDS
from quantized.calc.figure_map3d_ext_render import figure_rc, render_ext_figure
from quantized.calc.figure_map3d_layout import axes_3d, colorbar_axes, finish_3d
from quantized.calc.figure_map3d_scatter import scatter_active
from quantized.calc.figure_map_contour import draw_look_contours, look_contour
from quantized.calc.figure_map_look import (
    look_bar,
    look_centre,
    look_cmap_name,
    look_colormap,
    place_look_bar,
)
from quantized.calc.figure_map_marks import draw_marks as _draw_marks
from quantized.calc.figure_map_page import apply_page, page_cmap
from quantized.calc.figure_map_polygon import check_polygon, draw_polygon
from quantized.calc.figure_map_scalebar import check_scale_bar, draw_scale_bar
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_styles import figure_style

__all__ = ["MAP_KINDS", "log_decade_ticks", "render_map_figure"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
MAP_KINDS = ("contourf", "contour", "heatmap", "surface", "scatter3d", "waterfall")
_3D_KINDS = ("surface", "scatter3d", "waterfall")
_CONTOUR_SOURCES = ("grid", "points", "curves")
# Scattered-source kinds: the two tri-contours, and a 3-D scatter of the raw
# points themselves (never a regridded surface sampled as points).
_POINTS_KINDS = ("contour", "contourf", "scatter3d")
_NO_HEAT = ("filled", "filledLines", "lines")  # the look's kinds that draw no heat map


# A contour level count/list above this is a typo or an attack: `np.linspace`
# of 1e9 levels is an 8 GB allocation that kills the server process.
_MAX_LEVELS = 1000


def _contour_levels(
    z_min: float, z_max: float, levels: int | list[float], scale: str
) -> NDArray[np.float64]:
    """Explicit contour levels: ``levels`` count (or a list), lin or log spaced."""
    if isinstance(levels, (list, tuple)):
        if len(levels) > _MAX_LEVELS:
            raise ValueError(f"levels list has {len(levels)} entries; at most {_MAX_LEVELS}")
        arr = np.asarray(sorted(float(x) for x in levels), dtype=float)
        if arr.size < 2:  # matplotlib's contourf needs >= 2 levels
            raise ValueError("levels list needs at least 2 entries")
        return arr
    n = int(levels)
    if n < 2:
        raise ValueError("levels count must be >= 2")
    if n > _MAX_LEVELS:
        raise ValueError(f"levels count {n} is too large; at most {_MAX_LEVELS}")
    if not (np.isfinite(z_min) and np.isfinite(z_max) and z_max > z_min):
        raise ValueError("map has no finite z-range to contour")
    if scale == "log":
        if z_max <= 0:
            raise ValueError("log level_scale needs a positive z-range")
        lo = z_min if z_min > 0 else z_max * 1e-3
        return np.asarray(np.logspace(np.log10(lo), np.log10(z_max), n), dtype=float)
    if scale != "linear":
        raise ValueError("level_scale must be 'linear' or 'log'")
    return np.asarray(np.linspace(z_min, z_max, n), dtype=float)


def render_map_figure(
    x_axis: ArrayLike,
    y_axis: ArrayLike,
    z_grid: ArrayLike | None = None,
    *,
    contour_source: str = "grid",
    z_values: ArrayLike | None = None,
    kind: str = "contourf",
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    z_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    cmap: str = "viridis",
    levels: int | list[float] = 12,
    level_scale: str = "linear",
    label_contours: bool = True,
    colorbar: bool = True,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    view_elev: float = 30.0,
    view_azim: float = -60.0,
    view_zoom: float = 1.0,
    z_limits: Sequence[float] | None = None,
    equal_aspect: bool = False,
    lines: Sequence[Sequence[float]] | None = None,
    labels: Sequence[Mapping[str, Any]] | None = None,
    colorbar_log10: bool = False,
    note: str = "",
    max_lines: int = 0,
    curves: Sequence[Mapping[str, Any]] | None = None,
    drop_lines: bool = False,
    cell_labels: Mapping[str, Any] | None = None,
    scale_bar: Mapping[str, Any] | None = None,
    polygon: Sequence[Sequence[float]] | None = None,
    ext: Mapping[str, Any] | None = None,
    page: Mapping[str, Any] | None = None,
    look: Mapping[str, Any] | None = None,
) -> bytes:
    """Render a 2-D map to image bytes in the chosen ``kind``.

    Two input shapes, selected by ``contour_source``:

    - ``"grid"`` (default) — ``z_grid`` is ``(ny, nx)`` over ``x_axis``
      ``(nx,)`` / ``y_axis`` ``(ny,)`` (NaN outside the data hull is left
      blank), the regridded ``calc.map.MapData`` shape. All of ``MAP_KINDS``
      are available.
    - ``"points"`` — ``x_axis`` / ``y_axis`` / ``z_values`` are raw scattered
      arrays of equal length (e.g. an RSM point cloud straight off
      ``io/_xrdml_scan.py``'s snapshot/coupled layouts, never regridded).
      Only ``kind`` ``"contour"`` / ``"contourf"`` apply; the cloud is
      Delaunay-triangulated (``matplotlib.tri.Triangulation``) and drawn with
      ``tricontour`` / ``tricontourf``. Degenerate input (e.g. collinear
      points, or fewer than 3 finite points) raises ``ValueError``.

    ``kind``:

    - ``contourf`` / ``contour`` — filled / line contours; ``levels`` is a
      count or explicit list, ``level_scale`` lin or log, ``label_contours``
      draws inline labels on the line variant. Same level semantics
      (:func:`_contour_levels`) for both ``contour_source`` values.
    - ``heatmap`` — ``pcolormesh`` of the grid (``"grid"`` source only),
      rasterized at ``dpi`` inside an otherwise vector SVG/PDF (no cell seams).
    - ``bars3d`` / ``vectors3d`` — see ``calc.figure_map3d_ext`` (options in ``ext``).
    - ``surface`` / ``scatter3d`` / ``waterfall`` — static 3-D (mplot3d),
      viewed from (``view_elev``, ``view_azim``) in an orthographic
      projection magnified by ``view_zoom`` (0.5..3) -- the interactive 3-D
      view's own camera, so the figure matches the screen.

    ``fmt`` / ``style`` / size overrides match ``render_figure``. ``dpi``
    defaults to the style preset's calibrated resolution when not given
    (``None``), same as ``calc.figure``'s ``resolved_dpi`` convention; the
    preset's box-tick convention (``xtick.top``/``ytick.right`` mirrored
    when the preset draws a closed box) is honored too.

    ``z_limits`` (``[lo, hi]``, ``lo < hi``) is the colour range: the colormap
    and colourbar span it instead of the data's own extent -- the explicit
    colour limits the canvas paints over, which may be wider than the data
    (``tests/fixtures/wire/map_color_limits.json``). Contour LEVELS still come
    from the data. ``None`` = the data's extent, as before.

    A 2-D map is framed like the canvas (``mapRender.draw``): a ``heatmap`` at
    its grid's axis span, each cell centred on its axis value (``pcolormesh``
    alone widens the frame by half a cell), and ``equal_aspect`` sets one data
    unit per unit on both axes -- the canvas letterboxes a map whose two axes
    share a physical unit (Qx/Qz) the same way.

    ``lines`` (``[x0, y0, x1, y1]`` each) and ``labels`` (``{x, y, text}``
    each) are the map's committed slices and text labels in data coordinates
    (``MapSliceOverlay`` on screen), drawn over a 2-D map without moving its
    frame.

    ``colorbar_log10``: ``z`` (and ``z_limits``) are log10 of the quantity --
    MapStage's log colour scale -- so the colour bar ticks its decades and
    labels them with the VALUE (``1e-4``, ``0.01``), as the canvas bar does
    (:func:`log_decade_ticks`), instead of the bare exponents.

    ``scale_bar`` (``{length?, label?, unit?, corner, color}``) draws a scale bar in
    the map's X data units in a corner of a 2-D map (``calc.map_scalebar``); ``polygon`` (a list
    of ``[x, y]`` vertices, data coordinates) draws the polygon ROI outline (``calc.map_polygon``).

    ``look`` (``calc.figure_map_look``): the map's own stops, colours under / over the range and for
    missing cells, a centre value, and the colour bar's side, size, title, ticks and text.
    """
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if kind in EXT_3D_KINDS or kind in _3D_KINDS:
        cmap = look_cmap_name(cmap, look)  # a 3-D view takes the look's own stops
    if kind in EXT_3D_KINDS or (kind == "scatter3d" and scatter_active(ext)):
        # 3-D bars / vectors / scatter extras: calc.figure_map3d_ext(_render)
        return render_ext_figure(
            kind, x_axis, y_axis, z_grid, ext=ext or {}, contour_source=contour_source,
            z_values=z_values, log_decade_ticks=log_decade_ticks, title=title,
            x_label=x_label, y_label=y_label, z_label=z_label, fmt=fmt, style=style,
            cmap=cmap, colorbar=colorbar, width_in=width_in, height_in=height_in, dpi=dpi,
            view_elev=view_elev, view_azim=view_azim, view_zoom=view_zoom,
            z_limits=z_limits, colorbar_log10=colorbar_log10, note=note,
        )
    if kind not in MAP_KINDS:
        raise ValueError(f"kind must be one of {MAP_KINDS}")
    check_cell_labels(cell_labels)
    check_scale_bar(scale_bar)
    check_polygon(polygon)
    if contour_source not in _CONTOUR_SOURCES:
        raise ValueError(f"contour_source must be one of {_CONTOUR_SOURCES}")
    if kind in _3D_KINDS:
        check_zoom(view_zoom)
    curve_list: list[Any] = []
    clim = _z_limits(z_limits)
    colors: Any = page_cmap(page) or cmap  # an imported Origin page's own colour scale
    if kind not in _3D_KINDS:
        colors = look_colormap(colors, look)
    bar = look_bar(look) if kind not in _3D_KINDS else None
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)

    if contour_source == "points":
        if kind not in _POINTS_KINDS:
            raise ValueError(
                f"contour_source='points' only supports kind {_POINTS_KINDS}, got {kind!r}"
            )
        if z_values is None:
            raise ValueError("z_values is required when contour_source='points'")
        xr = np.asarray(x_axis, dtype=float).ravel()
        yr = np.asarray(y_axis, dtype=float).ravel()
        zr = np.asarray(z_values, dtype=float).ravel()
        if not (xr.size == yr.size == zr.size):
            raise ValueError(
                "x_axis/y_axis/z_values must have the same length for "
                f"contour_source='points', got {xr.size}/{yr.size}/{zr.size}"
            )
        finite = np.isfinite(xr) & np.isfinite(yr) & np.isfinite(zr)
        x, y, z = xr[finite], yr[finite], zr[finite]
        if kind == "scatter3d":
            if x.size < 3:
                raise ValueError(f"a 3-D scatter needs at least 3 finite points; found {x.size}")
            check_angles(view_elev, view_azim)
            check_extent(x, y, z)
        elif x.size < 3:
            raise ValueError("need at least 3 finite points to triangulate a scattered contour")
        z_min, z_max = float(np.min(z)), float(np.max(z))
    elif contour_source == "curves":
        check_curve_inputs(kind, view_elev, view_azim)
        curve_list = parse_curves(curves)
        x = y = z = np.empty(0)
        z_min = z_max = float("nan")
    else:
        if z_grid is None:
            raise ValueError("z_grid is required when contour_source='grid'")
        x = np.asarray(x_axis, dtype=float).ravel()
        y = np.asarray(y_axis, dtype=float).ravel()
        z = np.asarray(z_grid, dtype=float)
        if z.ndim != 2 or z.shape != (y.size, x.size):
            raise ValueError(f"z_grid must be (ny, nx) = ({y.size}, {x.size}), got {z.shape}")
        if x.size < 2 or y.size < 2:
            raise ValueError(f"a map needs at least a 2x2 grid, got ({y.size}, {x.size})")

        if kind in _3D_KINDS:
            check_grid_3d(kind, x, y, z, view_elev, view_azim)
        if np.any(np.isfinite(z)):
            z_min, z_max = float(np.nanmin(z)), float(np.nanmax(z))
        else:
            z_min = z_max = float("nan")  # all-gaps map; contour kinds raise below
            if kind == "heatmap":  # a blank 200 is worse than a clear refusal
                raise ValueError("map has no finite z values to draw (every cell is NaN)")
        if kind == "scatter3d":
            # A grid scatter is its finite cells as points: one path (and one cap).
            xg, yg = np.meshgrid(x, y)
            fin = np.isfinite(z)
            x, y, z = xg[fin], yg[fin], z[fin]
            contour_source = "points"
    if kind == "scatter3d" and x.size > MAX_SCATTER_POINTS:
        keep = decimate(x.size)
        note = f"{note} Plotting {keep.size:,} of {x.size:,} points, evenly sampled.".strip()
        x, y, z = x[keep], y[keep], z[keep]

    figsize = (width_in or st.fig_width_in, height_in or st.fig_height_in)
    rc = figure_rc(st)

    with render_scope(rc):
        # Rich-text labels (GOTO #5): de-math INVALID $...$ so savefig never
        # raises. Inside render_scope (review fix): every trial-parse below
        # reacquires the SAME re-entrant lock this scope already holds --
        # one real acquire per render, not one per label.
        title = safe_mathtext_label(title)
        x_label = safe_mathtext_label(x_label)
        y_label = safe_mathtext_label(y_label)
        z_label = safe_mathtext_label(z_label)
        # One new_figure() for both branches (review fix -- was duplicated,
        # one per branch, with the SAME arguments): only the axes-creation
        # call differs (3-D projection vs. a plain 2-D subplot).
        fig = new_figure(figsize=figsize)
        cax: Any = None
        if kind in _3D_KINDS:
            ax = axes_3d(fig)
        else:
            ax = fig.subplots()
        contour = look_contour(look) if kind == "heatmap" and contour_source == "grid" else None
        mappable = None if contour and contour["kind"] in _NO_HEAT else _draw(
            ax, kind, x, y, z, z_min, z_max, colors, levels, level_scale,
            label_contours, contour_source=contour_source,
            max_lines=max_lines, curve_list=curve_list,
        )
        if contour:
            mappable = draw_look_contours(
                ax, x, y, z, contour, colors, clim or (z_min, z_max), look, mappable
            )
        if kind == "scatter3d" and drop_lines:
            draw_drop_lines(ax, x, y, z)
        if kind in _3D_KINDS:
            set_view(ax, view_elev, view_azim, view_zoom)
        if clim is not None and mappable is not None:
            mappable.set_clim(*clim)
        if kind == "heatmap":
            ax.set_xlim(x[0], x[-1])
            ax.set_ylim(y[0], y[-1])
            span = clim or (z_min, z_max)
            look_centre(mappable, look, span)
            apply_page(ax, page, x=x, y=y, z=z, cmap=colors, clim=span, font_size=st.font_size)
        if equal_aspect and kind not in _3D_KINDS:
            ax.set_aspect("equal", adjustable="box")
        if kind not in _3D_KINDS:
            _draw_marks(ax, lines or [], labels or [], st.font_size)
            draw_polygon(ax, polygon)
        if kind in _3D_KINDS and colorbar and mappable is not None:
            cax = colorbar_axes(fig)  # a waterfall has no bar
        if title and kind not in _3D_KINDS:
            ax.set_title(title)
        if x_label:
            ax.set_xlabel(x_label)
        if y_label:
            ax.set_ylabel(y_label)
        if kind in _3D_KINDS and z_label:
            ax.set_zlabel(z_label)
        if colorbar_log10 and kind in _3D_KINDS:
            set_log_zticks(ax, log_decade_ticks)
        if colorbar and mappable is not None and bar is None:
            cb = (
                fig.colorbar(mappable, cax=cax, label=z_label or None) if cax is not None
                else fig.colorbar(mappable, ax=ax, label=z_label or None, shrink=0.8)
            )
            if colorbar_log10:
                ticks = log_decade_ticks(*mappable.get_clim())
                cb.set_ticks([k for k, _ in ticks], labels=[label for _, label in ticks])
        if kind in _3D_KINDS:  # a fixed, measured layout (figure_map3d_layout)
            note_3d = safe_mathtext_label(note) if note else ""
            finish_3d(fig, ax, cax, title, st.title_font_size, note_3d, st.font_size * 0.7)
        else:
            fig.tight_layout()
            if colorbar and mappable is not None and bar is not None:
                place_look_bar(
                    fig, ax, mappable, bar, z_label,
                    log10=colorbar_log10, log_ticks=log_decade_ticks,
                )
            if cell_labels and contour_source == "grid":
                draw_cell_labels(
                    fig, ax, mappable, kind, x, y, z, cell_labels,
                    font_size=st.font_size * 0.7, log10=colorbar_log10,
                )
            draw_scale_bar(ax, scale_bar, font_size=st.font_size * 0.7)
        # After tight_layout: a footnote must not shrink the axes.
        if note and kind not in _3D_KINDS:
            fig.text(
                0.01, 0.005, safe_mathtext_label(note), fontsize=st.font_size * 0.7, va="bottom"
            )
        return savefig_bytes(fig, fmt, dpi=resolved_dpi)


def log_decade_ticks(lo: float, hi: float) -> list[tuple[int, str]]:
    """Colour-bar ticks for a log10 range ``[lo, hi]`` (exponents): every
    decade inside, thinned evenly to at most six, each labelled with its
    VALUE -- ``1e{k}`` from ``|k| >= 3``, plain digits nearer 1. The canvas
    leg is ``mapColorbar.colorbarTicks``; both read
    ``tests/fixtures/wire/map_log_colorbar.json``."""
    k0 = math.ceil(lo)
    n = math.floor(hi) - k0 + 1
    if n <= 0:
        return []
    step = max(1, math.ceil(n / 6))
    ks = [k0 + i * step for i in range(math.ceil(n / step))]
    return [(k, f"1e{k}" if abs(k) >= 3 else f"{10.0**k:g}") for k in ks]


def _z_limits(z_limits: Sequence[float] | None) -> tuple[float, float] | None:
    """Validate ``z_limits``: two finite numbers, ascending, or ``None``."""
    if z_limits is None:
        return None
    lim = [float(v) for v in z_limits]
    if len(lim) != 2 or not all(np.isfinite(lim)) or not lim[0] < lim[1]:
        raise ValueError("z_limits must be two finite numbers [lo, hi] with lo < hi")
    return lim[0], lim[1]


def _draw(
    ax: Any,
    kind: str,
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    z: NDArray[np.float64],
    z_min: float,
    z_max: float,
    cmap: str,
    levels: int | list[float],
    level_scale: str,
    label_contours: bool,
    *,
    contour_source: str = "grid",
    max_lines: int = 0,
    curve_list: list[Any] | None = None,
) -> Any:
    """Draw the requested mark; return the colorbar mappable (or None)."""
    if contour_source == "curves":
        draw_curves(ax, curve_list or [], cmap)
        return None
    if contour_source == "points" and kind == "scatter3d":
        # The measured points themselves, coloured by z -- no grid, no resampling.
        # No depth shading: the screen colours every point by z alone.
        return ax.scatter(x, y, z, c=z, cmap=cmap, s=6, depthshade=False)
    if contour_source == "points":
        # x/y/z are flat, equal-length scattered arrays here (not a grid) --
        # Delaunay-triangulate the cloud and contour straight off the
        # triangulation, no regridding. Same level semantics as the grid path.
        lv = _contour_levels(z_min, z_max, levels, level_scale)
        try:
            tri = mtri.Triangulation(x, y)
        except RuntimeError as exc:
            # qhull raises RuntimeError on degenerate input (e.g. all points
            # collinear) -- surface it as a clean ValueError (-> 422), not a
            # matplotlib internals leak.
            raise ValueError(
                "points are degenerate (e.g. collinear) and cannot be triangulated"
            ) from exc
        if kind == "contourf":
            return ax.tricontourf(tri, z, levels=lv, cmap=cmap)
        cs = ax.tricontour(tri, z, levels=lv, cmap=cmap)
        if label_contours:
            ax.clabel(cs, inline=True, fontsize=7, fmt="%.3g")
        return cs

    if kind == "heatmap":
        # Rasterized at the export dpi, the mesh ONLY (axes, ticks, labels,
        # marks stay vector): as one polygon per cell, every SVG/PDF viewer
        # antialiased each cell's edges separately and the background showed
        # through as faint seams. Matplotlib's colour bar does the same.
        return ax.pcolormesh(x, y, z, cmap=cmap, shading="auto", rasterized=True)
    if kind in ("contourf", "contour"):
        lv = _contour_levels(z_min, z_max, levels, level_scale)
        if kind == "contourf":
            return ax.contourf(x, y, z, levels=lv, cmap=cmap)
        cs = ax.contour(x, y, z, levels=lv, cmap=cmap)
        if label_contours:
            ax.clabel(cs, inline=True, fontsize=7, fmt="%.3g")
        return cs

    # 3-D kinds (the camera is set once, by set_view, after drawing)
    xg, yg = np.meshgrid(x, y)  # (ny, nx)
    if kind == "surface":
        return draw_surface(ax, x, y, z, cmap)
    # (a grid scatter3d never reaches here: render_map_figure flattens it to points)
    # waterfall: one profile line per y-row, stacked in depth
    line_cmap = matplotlib.colormaps[cmap]
    rows = step_rows(z, max_lines)  # rows with data only, evenly stepped
    for j in rows:
        row = z[j]
        finite = np.isfinite(row)
        if not finite.any():
            continue
        frac = j / max(1, y.size - 1)
        ax.plot(x[finite], np.full(int(finite.sum()), y[j]), row[finite], color=line_cmap(frac))
    return None
