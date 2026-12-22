"""Publication rendering for faceted (small-multiples) plots.

ORIGIN_GAP_PLAN #21 (export half, faceting) + GUI_INTERACTION #12 slice 4b
(stat-stage faceted export). Pure layer: N independently pre-split panels
sharing scales/labels -> image bytes out. ``render_facets_figure`` mirrors
the interactive xy facet splitter (frontend ``lib/facet.facetPayloads``):
each panel is already the (label, x, series) data for one categorical level.
The per-panel hit-map sibling (``render_facets_figure_map``, FU-facet-
hitmap: the same image plus one axes entry and hit elements per panel) lives
in ``calc.figure_facets_map`` (split out to stay under the 500-line ceiling);
it shares this module's ``draw_facet_grid``, so a faceted preview's geometry
always describes the SAME figure ``render_facets_figure`` produces.
``render_stat_facets_figure``/``render_categorical_facets_figure`` mirror
the interactive StatStage's OWN facet grid (``useStatStage``'s
``drawFacets``) for box/violin and bar mode respectively — reusing
``figure_statplots``/``figure_categorical``'s per-panel draw functions so a
single facet renders byte-identically to that module's flat single-panel
export. All three share this module's grid-layout helpers
(``_grid_shape``/``_new_grid_figure``): the SAME ``ceil(sqrt(n))``-column,
auto-wrapping-row layout the screen's CSS grid uses
(``Math.ceil(Math.sqrt(n)))`` columns — see ``StatStage.tsx``/
``GraphPreview.tsx``), so an exported faceted figure tiles identically to
what's on screen.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np

from quantized.calc.axis_cross import apply_cross
from quantized.calc.figure import _plot_kwargs
from quantized.calc.figure_facets_grid import _grid_setup, _new_grid_figure
from quantized.calc.figure_facets_legend import lay_out_facets
from quantized.calc.figure_greyscale import greyscale_facet_panels
from quantized.calc.figure_label_step import panel_hint
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_legend_name import plain_legend
from quantized.calc.figure_marks import PANEL_MARKS_NOT_DRAWN, warn_marks_not_drawn
from quantized.calc.figure_overrides import apply_axis_shape_overrides
from quantized.calc.figure_render import render_scope, savefig_bytes
from quantized.calc.figure_scale import apply_axis_scale
from quantized.calc.figure_skip_rows import drop_skipped_rows
from quantized.calc.figure_series_rug import draw_series_rug
from quantized.calc.figure_stat_bar_values import apply_stat_bar_values_all
from quantized.calc.figure_stat_right_axis import add_right_axis, facet_right, right_spaced
from quantized.calc.figure_symbols import apply_symbol_details
from quantized.calc.figure_text_fonts import style_figure, style_legend, style_title
from quantized.calc.figure_text_symbols import warn_text_source_unresolved
from quantized.calc.figure_ticks import apply_tick_formats
from quantized.heavy_import import heavy_imports

__all__ = [
    "draw_facet_grid",
    "render_facets_figure",
    "render_stat_facets_figure",
    "render_categorical_facets_figure",
]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")


def draw_facet_grid(
    axes: list[Any],
    panels: list[dict[str, Any]],
    *,
    st: Any,
    resolved_x_scale: str,
    resolved_y_scale: str,
    x_fmt: Mapping[str, Any] | None = None,
    y_fmt: Mapping[str, Any] | None = None,
    overrides: Mapping[str, Any] | None = None,
    greyscale: bool = False,
) -> list[list[Any]]:
    """The shared per-panel facet drawing core (F4.4 follow-up): draws
    ``panels`` INTO caller-provided ``axes`` -- line plot, facet-level title
    (``safe_mathtext_label``), axis scale (``apply_axis_scale``), tick
    formats (``apply_tick_formats``), spines/box, grid, the R3 override
    subset (``apply_axis_shape_overrides``, ``x_lim`` only -- see this
    module's ``overrides`` doc on ``render_facets_figure``), legend, and
    hides any trailing cells in ``axes`` past ``len(panels)``. A series'
    optional ``"style"`` (its channel's own, FEATURE-001; an encoding's,
    ``calc.plotting_encoded_facets``) styles it as the flat renderer would
    (``_plot_kwargs``). A panel has a legend when it draws more than one
    series or carries ``"key": True`` (an encoded panel, always).
    ``greyscale`` (P3.3 print-safe export, U2) greys every series' style once
    over the whole grid first (``calc.figure_greyscale.greyscale_facet_panels``).

    Returns the per-panel drawn series artists (FU-facet-hitmap), one list
    per panel in ``panels`` order, mirroring ``calc.figure.draw_series_axes``'s
    own per-series return -- consumed by ``figure_hitmap.collect_facet_map``
    to build a series line's pixel hit box without re-deriving it from
    ``ax.lines`` (a caller that doesn't need them, e.g.
    ``figure_page_facets.draw_facet_panel_cell``, simply ignores the return
    value; drawn-into-``axes`` side effects are unchanged).

    Extracted out of ``render_facets_figure`` so the SAME per-panel body
    draws a faceted panel embedded as a real vector sub-grid inside one cell
    of a figure page (``calc.figure_page_facets.draw_facet_panel_cell``),
    not just a standalone facet figure. The caller owns EVERYTHING outside
    the per-panel loop: creating the figure/axes (and any sharex/sharey
    wiring -- this function assumes ``axes`` are already linked/unlinked as
    the caller wants), the figure- or cell-level title/x_label/y_label,
    layout, and savefig. ``axes`` must have length >= ``len(panels)``;
    entries past that are hidden (``set_visible(False)``), matching
    ``render_facets_figure``'s own trailing-cell convention.
    """
    ov = dict(overrides or {})
    fonts = ov.get("text_fonts")  # legend / plot-title font (calc.figure_text_fonts)
    if greyscale:
        panels = greyscale_facet_panels(panels)
    n = len(panels)
    styles = [s.get("style") for p in panels for s in p.get("series", [])]
    warn_marks_not_drawn(styles, "facet figures", PANEL_MARKS_NOT_DRAWN)
    warn_text_source_unresolved(styles, "facet figures")
    panel_artists: list[list[Any]] = []
    for i, panel in enumerate(panels):
        ax = axes[i]
        x = np.asarray(panel.get("x", []), dtype=float)
        series = panel.get("series", [])
        artists: list[Any] = []
        for si, s in enumerate(series):
            kw = _plot_kwargs(st.line_width, st.marker_size, s.get("style"))  # P1.4 encoded
            yv = np.asarray(s.get("y", []), dtype=float)
            # a curve's own measured points (a SIMS element): its other rows are not drawn and do not break the line
            xs, yv = drop_skipped_rows(x, yv, s.get("style"))
            (line,) = ax.plot(
                xs, yv,
                label=safe_mathtext_label(str(s.get("label", f"s{si}"))), **kw,
            )
            apply_symbol_details(line, s.get("style"))  # gap audit 4 G10
            # plan item 20: rug ticks in each panel
            draw_series_rug(ax, xs, yv, s.get("style"), line.get_color())
            artists.append(line)
        panel_artists.append(artists)
        label = safe_mathtext_label(str(panel.get("label", "")))
        # The screen's panel titles carry the plot title's font.
        style_title(ax.set_title(label, fontsize=st.font_size), fonts)
        apply_axis_scale(ax, "x", resolved_x_scale)
        apply_axis_scale(ax, "y", resolved_y_scale)
        apply_tick_formats(ax, x_fmt, y_fmt)
        if not st.box_on:
            ax.spines["top"].set_visible(False)
            ax.spines["right"].set_visible(False)
        if st.grid_alpha > 0:
            ax.grid(True, alpha=st.grid_alpha)
        # R3: explicit overrides win over the style-based box/grid above --
        # same ordering as the flat renderer's own draw_series_axes ->
        # _apply_overrides sequence. x_lim ONLY (no y_lim -- see
        # render_facets_figure's own `overrides` doc).
        apply_axis_shape_overrides(ax, st, ov, lim_keys=("x_lim",))
        # Gap audit 4 G17: an axis crossing, as each facet panel draws it on screen.
        apply_cross(ax, "x", x_fmt, "bottom")
        apply_cross(ax, "y", y_fmt, "left")
        if len(series) > 1 or panel.get("key"):
            size = max(6.0, st.legend_font_size - 2)
            leg = plain_legend(ax, fontsize=size, frameon=st.legend_box)
            style_legend(leg, fonts)
    for j in range(n, len(axes)):
        axes[j].set_visible(False)
    return panel_artists


def render_facets_figure(
    panels: list[dict[str, Any]],
    *,
    x_log: bool = False,
    y_log: bool = False,
    # MAIN #12 (Arrhenius reciprocal axis): the scale source of truth when
    # set, resolved the SAME way the flat renderer does
    # (`calc.figure_scale.resolve_axis_scale`) -- `x_log`/`y_log` are the
    # back-compat fallback for a caller that only sets the boolean. Without
    # this, a log-scaled faceted view exported with LINEAR axes -- the
    # frontend (`lib/figureContract.ts`) never sends `x_log`/`y_log` at all,
    # only `x_scale`/`y_scale`.
    x_scale: str | None = None,
    y_scale: str | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int = 200,
    # MAIN_PLAN #35: transparent canvas instead of the preset background --
    # mirrors the flat renderer's own `transparent` (`calc.figure`).
    transparent: bool = False,
    # MAIN #24: tick-label number format, mirroring the screen's xFmt/yFmt
    # (`useMultiPanelStage.ts` passes them into the facet grid's `buildOpts`
    # the same as the flat plot) -- see `calc.figure_ticks.apply_tick_formats`.
    x_fmt: Mapping[str, Any] | None = None,
    y_fmt: Mapping[str, Any] | None = None,
    # Fix-round R3: the NARROW subset of property-panel overrides the
    # screen's own facet grid actually honors per panel --
    # `useMultiPanelStage.ts`'s facet branch passes `xLim: xLim ??
    # sharedXDomain(...)` (an explicit box-zoom/manual xLim wins over the
    # shared-domain default; matplotlib's own `sharex` autoscale already
    # gives the shared-domain default for free), `showGrid`, and `axisBox:
    # showAxisBox` -- but NEVER `yLim` (each panel keeps its own
    # independent y-autoscale), legend position/title, annotations, ref
    # lines, region shades, or margins, none of which that branch passes to
    # `buildOpts` at all. Applying the FULL override set here (as the flat
    # path does) would render things the screen's facet grid never shows.
    overrides: Mapping[str, Any] | None = None,
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    greyscale: bool = False,  # P3.3 print-safe -- see draw_facet_grid
) -> bytes:
    """Render one small-multiples panel per facet level.

    Each ``panels[i]`` is ``{"label": str, "x": [...], "series": [{"label":
    str, "y": [...]}]}`` — a pre-split slice of data for one categorical
    level (see the frontend's ``lib/facet.facetPayloads``). Panels tile into
    as-square-as-possible rows/columns and share ONE x-domain (``sharex``) so
    the x axis means the same thing in every panel — the same contract
    ``lib/facet.sharedXDomain`` + `MultiPanelStage`'s screen render use — but
    each panel keeps its OWN independent y-autoscale (``sharey=False``): the
    interactive facet grid (``useMultiPanelStage.ts``) never forces one
    y-range across panels either, unlike a real axis-break grid, which shares
    y and lets x vary (``calc.figure_break``'s counterpart). Each panel
    carries its own facet-level title, and unused trailing grid cells (when
    the panel count isn't a perfect rows*cols rectangle) are hidden.

    ``x_scale``/``y_scale`` and ``x_fmt``/``y_fmt`` are applied to EVERY
    panel's axes via the SAME helpers the flat single-panel renderer uses
    (:func:`quantized.calc.figure_scale.apply_axis_scale`,
    :func:`quantized.calc.figure_ticks.apply_tick_formats`) so a faceted
    export honors the same scale/tick-format choices the flat export does.
    ``overrides`` -- see the parameter's own doc above for exactly which
    keys apply and why (screen parity, not flat-path parity).
    """
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    # Lazy import: the figure-building core is split into `figure_facets_map`
    # purely to stay under the 500-line god-module ceiling (that module
    # imports `draw_facet_grid` FROM this one at its own top level, so a
    # top-level import here would cycle) -- see that module's header.
    with heavy_imports("quantized.calc.figure_facets_map"):
        from quantized.calc.figure_facets_map import _facet_grid

    with _facet_grid(
        panels, x_log=x_log, y_log=y_log, x_scale=x_scale, y_scale=y_scale,
        title=title, x_label=x_label, y_label=y_label, style=style,
        width_in=width_in, height_in=height_in, x_fmt=x_fmt, y_fmt=y_fmt,
        overrides=overrides, greyscale=greyscale,
    ) as built:
        return savefig_bytes(
            built.fig, fmt, dpi=dpi, transparent=transparent, svg_text_as_paths=svg_text_as_paths
        )


def render_stat_facets_figure(
    panels: list[dict[str, Any]],
    *,
    default_kind: str,
    dist: str = "norm",
    bins: str | int = "fd",
    fit: str | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    show_n: bool = False,
    caveat: str | None = None,
    marks: dict[str, Any] | None = None,
    axis_style: dict[str, Any] | None = None,
    show_connect_means: bool = False,
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    text_fonts: Mapping[str, Any] | None = None,  # legend / plot-title font (figure_text_fonts)
) -> bytes:
    """Faceted box/violin export (GUI_INTERACTION #12 slice 4b, StatStage's
    "facet by" grid). Each ``panels[i]`` is ``{"label": str, "kind": "box" |
    "violin" (optional), "data": [[...], ...], "labels": [...] | None}``.

    ``kind`` is per-facet MODE FIDELITY: the interactive StatStage computes
    each facet slice independently (``useStatStage.computeFacetGroupDraws``)
    and a violin slice whose own ``/api/statplots/violin`` call failed
    degrades to a box plot for JUST that slice (never fabricating a KDE) —
    omitting ``kind`` falls back to ``default_kind`` (today's degrade-free
    case, every panel the same requested kind), while an explicit per-panel
    ``kind`` reproduces a mixed grid exactly as the screen showed it.

    Reuses ``figure_statplots._draw_statplot`` for each panel so a single
    facet renders byte-identically to that module's flat single-panel path --
    including P2.6 box 2's empty slots, ``show_n`` counts and ``caveat``
    footnote (``calc.figure_group_notes``) and P2.6 box 1's ``marks``
    (points / jitter / summary marker / error bars) and ``axis_style``
    (label rotation / wrapping / two-tier nested axis), applied to every
    panel alike. A panel's optional ``"kind": "strip"`` and
    ``"point_row_indices"`` (its groups' ORIGINAL rows, parallel to ``data``)
    draw its jittered points with the screen's hash; a panel without them
    shows no jittered points (``figure_stat_marks.facet_marks``).
    ``show_connect_means`` joins each box / strip panel's own means, lifted
    at its optional ``"connect_breaks"`` (the flat request's rule, per panel);
    a panel's optional ``"colors"`` colours its glyphs (P1.4 Color-by).
    """
    with heavy_imports(
        "quantized.calc.figure_group_notes", "quantized.calc.figure_stat_marks",
        "quantized.calc.figure_statplots",
    ):
        from quantized.calc.figure_group_notes import add_caveat, supxlabel_above_caveat
        from quantized.calc.figure_stat_marks import facet_marks
        from quantized.calc.figure_statplots import _GROUPED, _draw_statplot

    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if not panels:
        raise ValueError("panels must be non-empty")

    n = len(panels)
    st, figsize, rc = _grid_setup(style, n, width_in, height_in, box_ticks=True)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)

    with render_scope(rc):
        # Rich-text labels (GOTO #5): de-math INVALID $...$ so savefig never
        # raises. Inside render_scope (review fix): every trial-parse below
        # reacquires the SAME re-entrant lock this scope already holds --
        # one real acquire per render, not one per label.
        title = safe_mathtext_label(title)
        x_label = safe_mathtext_label(x_label)
        y_label = safe_mathtext_label(y_label)
        Labels = list[str] | None
        prepared: list[tuple[str, str, Any, Labels, Labels, dict[str, Any]]] = []
        for p in panels:
            label = safe_mathtext_label(str(p.get("label", "")))
            kind = p.get("kind") or default_kind
            if kind not in _GROUPED:
                raise ValueError(f"facet kind must be one of {_GROUPED}")
            data = p.get("data")
            if not isinstance(data, list) or not data:
                raise ValueError(f"facet {label!r} needs a non-empty list of groups")
            flabels = p.get("labels")
            # Review finding 8: the raw labels ride alongside the sanitized
            # ones (`_draw_statplot`'s own `raw_labels` doc).
            raw_flabels = [str(g) for g in flabels] if flabels else None
            flabels = [safe_mathtext_label(str(g)) for g in flabels] if flabels else flabels
            prepared.append((label, kind, data, flabels, raw_flabels, p))
        fig, axes = _new_grid_figure(n, figsize)
        panel_rows = zip(axes, prepared, strict=True)
        any_outer = False
        for ax, panel in panel_rows:
            label, kind, data, flabels, raw_flabels, p = panel
            y_domain, panel_tiers = p.get("y_domain"), p.get("tiers")
            rows = p.get("point_row_indices")
            right_of = facet_right(p)  # F-985: this panel's own right-hand Y
            n_groups = len(data)
            data = right_spaced(data, kind, y_domain, right_of)
            # Review finding 4: a nested axis's [outer, inner] pairs are PER-PANEL (each panel's
            # own labels), never the shared `axis_style.tiers` (computed for a DIFFERENT label
            # set); `tiered` stays shared, gating each panel's string-split fallback.
            panel_style = (
                {**(axis_style or {}), "tiers": panel_tiers} if panel_tiers else axis_style
            )
            outer = _draw_statplot(
                ax, kind, data, flabels, dist, bins, fit, st, show_n=show_n,
                marks=facet_marks(marks, kind, has_rows=rows is not None), axis_style=panel_style,
                raw_labels=raw_flabels, point_row_indices=rows,
                show_connect_means=show_connect_means, connect_breaks=p.get("connect_breaks"),
                colors=p.get("colors"),
            )
            panel_hint(ax, outer)  # this panel thinned its labels: say so on it
            # Review finding 5: at least one panel drew a two-tier nested
            # axis (its own outer-level row) -- the shared x title/caveat
            # band below (there is no single outer axis, unlike the flat
            # path's `(outer or ax).set_xlabel`, to move it onto) needs the
            # same TIER_BAND more room, or it sits on top of that tier.
            any_outer = any_outer or outer is not None
            # Review finding 2: this panel's OWN canvas domain, on screen and in the export alike.
            if y_domain is not None:
                ax.set_ylim(float(y_domain[0]), float(y_domain[1]))
            add_right_axis(ax, kind, n_groups, y_domain, right_of)
            ax.set_title(label, fontsize=st.font_size)
            if not st.box_on:
                ax.spines["top"].set_visible(False)
                ax.spines["right"].set_visible(False)
        if title:
            fig.suptitle(title)
        supxlabel_above_caveat(fig, x_label, caveat, tiered=any_outer)
        if y_label:
            fig.supylabel(y_label)
        style_figure(fig, text_fonts)
        fig.tight_layout(rect=add_caveat(fig, caveat, tiered=any_outer))  # None = default layout
        apply_stat_bar_values_all(fig)  # values on the bars, layout final
        return savefig_bytes(fig, fmt, dpi=resolved_dpi, svg_text_as_paths=svg_text_as_paths)


def render_categorical_facets_figure(
    panels: list[dict[str, Any]],
    *,
    stacked: bool = False,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int = 200,
    caveat: str | None = None,
    axis_style: dict[str, Any] | None = None,
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    text_fonts: Mapping[str, Any] | None = None,  # legend / plot-title font (figure_text_fonts)
    show_legend: bool = True,  # the plot's own legend setting (PlotView.showLegend)
) -> bytes:
    """Faceted grouped/stacked bar export (GUI_INTERACTION #12 slice 4b,
    StatStage's bar-mode "facet by" grid). Each ``panels[i]`` is
    ``{"label": str, "groups": [...], "series": [...], "values": [[...]],
    "errors": [[...]] | None}`` — a SELF-CONTAINED category x series matrix
    (a facet's category set can differ slice to slice when a grouped-by
    column level is absent from that slice, so panels never share one
    ``groups`` list). Reuses ``figure_categorical._draw_categorical_bars``
    so a single panel matches that module's flat single-panel export.

    ``series`` is assumed consistent across panels (the same plotted
    channels every slice draws), so ONE legend on the first panel documents
    the whole figure rather than repeating it in every small cell.

    P2.6 box 2: an optional per-panel ``"counts"`` (``[group][series]``)
    labels each grouped bar ``n=K``, and ``caveat`` becomes a footnote --
    the flat renderer's behaviour, via the same helpers. An optional
    per-panel ``"bar_marks"`` (``figure_stat_marks.overlay_bar_marks``'s
    keywords, that panel's own ``raw`` / ``raw_rows``) draws its points and
    summary marker as the flat export does; stacked panels draw none. An
    optional per-panel ``"colors"`` colours its categories (P1.4 Color-by), and
    ``"palette"`` its series otherwise (the canvas' ``seriesColor(i)``).
    """
    with heavy_imports("quantized.calc.figure_categorical", "quantized.calc.figure_group_notes"):
        from quantized.calc.figure_categorical import (
            _draw_categorical_bars,
            _to_counts,
            _to_error_matrix,
            _to_matrix,
        )
        from quantized.calc.figure_group_notes import add_caveat, supxlabel_above_caveat

    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if not panels:
        raise ValueError("panels must be non-empty")

    n = len(panels)
    st, figsize, rc = _grid_setup(style, n, width_in, height_in, box_ticks=False)

    with render_scope(rc):
        # Rich-text labels (GOTO #5): de-math INVALID $...$ so savefig never
        # raises. Inside render_scope (review fix): every trial-parse below
        # reacquires the SAME re-entrant lock this scope already holds --
        # one real acquire per render, not one per label.
        title = safe_mathtext_label(title)
        x_label = safe_mathtext_label(x_label)
        y_label = safe_mathtext_label(y_label)
        prepared = []
        for p in panels:
            label = safe_mathtext_label(str(p.get("label", "")))
            raw_groups = [str(g) for g in p.get("groups", [])]  # review finding 8
            groups = [safe_mathtext_label(g) for g in raw_groups]
            series = [safe_mathtext_label(str(s)) for s in p.get("series", [])]
            if not groups:
                raise ValueError(f"facet {label!r} needs a non-empty groups list")
            if not series:
                raise ValueError(f"facet {label!r} needs a non-empty series list")
            vals = _to_matrix(
                p.get("values", []), len(groups), len(series), f"facet {label!r} values"
            )
            errs = _to_error_matrix(p.get("errors"), len(groups), len(series))
            cnts = None if stacked else _to_counts(p.get("counts"), len(groups), len(series))
            marks = p.get("bar_marks")  # stacked panels draw none (_draw_categorical_bars)
            prepared.append((label, groups, series, vals, errs, cnts, raw_groups, marks, p))
        fig, axes = _new_grid_figure(n, figsize)
        cat_rows = zip(axes, prepared, strict=True)
        for ax, (label, groups, series, vals, errs, cnts, raw_groups, bar_marks, p) in cat_rows:
            outer = _draw_categorical_bars(
                ax, groups, series, vals, errs, stacked, cnts, axis_style, raw_groups, bar_marks,
                p.get("colors"), p.get("palette"), None, p.get("series_looks"), p.get("geometry"),
            )
            panel_hint(ax, outer)
            ax.set_title(label, fontsize=st.font_size)
            if not st.box_on:
                ax.spines["top"].set_visible(False)
                ax.spines["right"].set_visible(False)
            if st.grid_alpha > 0:
                ax.grid(True, alpha=st.grid_alpha, axis="y")
        first_series = prepared[0][2]
        if show_legend and len(first_series) > 1:
            size = max(6.0, st.legend_font_size - 2)
            plain_legend(axes[0], frameon=st.legend_box, fontsize=size, loc=st.legend_location)
        if title:
            fig.suptitle(title)
        supxlabel_above_caveat(fig, x_label, caveat)
        fig.supylabel(y_label) if y_label else None
        style_figure(fig, text_fonts)
        lay_out_facets(fig, axes, add_caveat(fig, caveat), text_fonts, first_is_key=True)
        return savefig_bytes(fig, fmt, dpi=dpi, svg_text_as_paths=svg_text_as_paths)
