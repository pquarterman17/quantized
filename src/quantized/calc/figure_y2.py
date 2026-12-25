"""Secondary (right) Y-axis rendering for figure export (twinx).

Split out of ``calc.figure`` purely to stay under the 500-line god-module
ceiling (mirrors ``figure_break``/``figure_overrides``/``figure_scale``) --
the behavioural contract is still ``calc.figure``'s: ``_render_impl`` lazily
imports :func:`render_with_secondary_axis` exactly once, when its
``y2_mask`` has at least one ``True`` entry (the same lazy-import pattern
``figure_break`` already uses there). Pure layer: no fastapi/pydantic
imports.

``calc.plotting.PlotState.y2_keys``/``PlotSeries.axis`` already carry the
primary-vs-secondary split through the INTERACTIVE series builder (uPlot
draws both scales on one shared canvas); this module is the matplotlib
EXPORT counterpart, which has no such shared-canvas concept -- a real
``Axes.twinx()`` is required instead. That is the whole reason this module
exists: before it, the export route sent every plotted channel (primary
+ y2) to a SINGLE axes, silently flattening the secondary-axis curves onto
the primary scale.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.axis_lines import without_opposite
from quantized.calc.axis_style import apply_axis_style
from quantized.calc.figure import _plot_kwargs, draw_series_axes
from quantized.calc.figure_axis_titles import apply_axis_titles, read_downward
from quantized.calc.figure_bar_kinds import (
    PERCENT_LIM,
    apply_axis_fills,
    artist_color,
    bar_room,
    percent_on,
)
from quantized.calc.figure_bar_values import apply_bar_values
from quantized.calc.figure_bars import stacked_series
from quantized.calc.figure_colorscatter import draw_color_scatter
from quantized.calc.figure_cut_note import Y2_NOTE_PREFIX, apply_line_cut_note
from quantized.calc.figure_decor import (
    _apply_ref_lines,
    _apply_region_shades_under,
    _split_region_shades_by_axis,
)
from quantized.calc.figure_errorbars import apply_error_bars
from quantized.calc.figure_fill_apply import apply_fill as _apply_fill
from quantized.calc.figure_inset import apply_inset
from quantized.calc.figure_interleave import interleave_curves
from quantized.calc.figure_layers import apply_layers
from quantized.calc.figure_legend_order import draw_legend, tag_series_slots
from quantized.calc.figure_marks import (
    DropLine,
    apply_drop_lines,
    collect_drop,
    draw_marked_series,
    fill_xy,
    warn_marks_not_drawn,
)
from quantized.calc.figure_orient import TransposedAxes, oriented
from quantized.calc.figure_overrides import legend_kwargs, minor_ticks_on
from quantized.calc.figure_paint_order import CurveOrder
from quantized.calc.figure_scale import apply_axis_scale, drawable_lim, resolve_axis_scale
from quantized.calc.figure_scale_bars import defer_bars
from quantized.calc.figure_side_owner import hidden_sides, own_sides
from quantized.calc.figure_styles import FigureStyle
from quantized.calc.figure_text_fonts import apply_text_fonts
from quantized.calc.figure_ticks import apply_tick_formats, apply_tick_steps
from quantized.calc.figure_twin_legend import raise_legends
from quantized.calc.figure_twin_legend_gap import clear_right_axes
from quantized.calc.multi_y_slots import slot_pt
from quantized.heavy_import import heavy_imports

__all__ = ["draw_secondary_axes", "render_with_secondary_axis"]


def _remap_fill_vs(
    styles: Sequence[Mapping[str, Any] | None] | None,
    keep_map: Mapping[int, int],
) -> list[Mapping[str, Any] | None] | None:
    """Rewrite each style's ``fill: {"vs": <old full-request position>}`` to
    its NEW position within THIS subset (``keep_map``); a fill partner that
    crossed into the OTHER axis group (not in ``keep_map``) is dropped --
    filling between two curves on different scales has no sensible meaning,
    and leaving a stale ``vs`` would otherwise risk it silently resolving to
    the WRONG series post-split (a different series can land at the same
    local index the old one had). Mirrors ``_apply_fill``'s existing
    "unresolvable vs -> no fill" contract rather than introducing a new
    failure mode."""
    if styles is None:
        return None
    out: list[Mapping[str, Any] | None] = []
    for spec in styles:
        fill = spec.get("fill") if spec else None
        if spec and isinstance(fill, Mapping) and isinstance(fill.get("vs"), int):
            new_vs = keep_map.get(fill["vs"])
            spec = (
                {**spec, "fill": {**fill, "vs": new_vs}}
                if new_vs is not None
                else {k: v for k, v in spec.items() if k != "fill"}
            )
        out.append(spec)
    return out


def _split_by_mask(
    series: Sequence[tuple[str, ArrayLike]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    y2_mask: Sequence[bool],
) -> tuple[
    list[tuple[str, ArrayLike]],
    list[Mapping[str, Any] | None] | None,
    list[tuple[str, ArrayLike]],
    list[Mapping[str, Any] | None] | None,
]:
    """Split ``series``/``series_styles`` into (primary, y2) subsets by
    ``y2_mask`` (parallel booleans), preserving each group's own relative
    request order -- every series stays bonded to ITS OWN style entry
    across the split (the off-by-one class this function exists to rule
    out)."""
    aligned: list[Mapping[str, Any] | None] | None = None
    if series_styles is not None:
        aligned = [
            series_styles[i] if i < len(series_styles) else None
            for i in range(len(series))
        ]
    primary_map: dict[int, int] = {}
    secondary_map: dict[int, int] = {}
    pi = si = 0
    for old, is_y2 in enumerate(y2_mask):
        if is_y2:
            secondary_map[old] = si
            si += 1
        else:
            primary_map[old] = pi
            pi += 1

    primary = [s for old, s in enumerate(series) if old in primary_map]
    secondary = [s for old, s in enumerate(series) if old in secondary_map]
    primary_styles = None
    secondary_styles = None
    if aligned is not None:
        primary_styles = _remap_fill_vs([aligned[old] for old in primary_map], primary_map)
        secondary_styles = _remap_fill_vs([aligned[old] for old in secondary_map], secondary_map)
    return primary, primary_styles, secondary, secondary_styles


def draw_secondary_axes(
    fig: Any,
    ax2: Any,
    xv: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    *,
    st: FigureStyle,
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    y_scale: str | None = None,
    y_label: str = "",
    y_fmt: Mapping[str, Any] | None = None,
    y_step: float | None = None,
    color_offset: int = 0,
    minor_ticks: Any = False,
    error_spans: Sequence[Mapping[str, Any] | None] | None = None,
) -> list[Any]:
    """Plot ``series`` (the y2 subset, in request order) onto an EXISTING
    ``twinx()`` axes: lines, y-axis scale/label/tick-format/step. NO
    overrides sweep, NO legend, NO grid, NO title -- the primary axes owns
    all of those (:func:`render_with_secondary_axis` rebuilds one combined
    legend after both axes are drawn). The ONE exception is ``minor_ticks``
    (GUI_INTERACTION #12 slice 4a): a single explicit bool, not the ``ov``
    dict, threaded through by the caller so a log-scaled secondary axis
    still gets minor ticks -- see this function's own ``ax2.minorticks_on()``
    call below, which mirrors ``calc.figure_overrides._apply_overrides``'s
    ``ticks.minor`` handling for the primary axes verbatim.

    COLOR STABILITY: a fresh ``twinx()`` axes gets its OWN matplotlib prop
    cycle, restarting at C0 -- colliding with whatever the primary axes'
    own auto-cycle already used. Any series here WITHOUT an explicit style
    color is assigned ``C{(color_offset + i) % 10}`` (``i`` = its position
    within THIS y2 subset), continuing the sequence as if it were drawn
    right after the primary series on one shared cycle. ``color_offset`` is
    normally ``len(primary_series)``; the primary axes'
    (:func:`quantized.calc.figure.draw_series_axes`) own auto-cycle is
    never itself touched by this module.

    Returns the per-series drawn artist, in ``series`` order.
    """
    artists: list[Any] = []
    log = resolve_axis_scale(y_scale, False) == "log"
    series, series_styles = stacked_series(xv, series, series_styles, percent_ok=not log)
    order = CurveOrder(ax2)  # a later curve covers an earlier one, within this axis, as on screen
    for i, (label, y) in enumerate(series):
        order.mark()
        spec = series_styles[i] if series_styles and i < len(series_styles) else None
        yv = np.asarray(y, dtype=float)
        kw = _plot_kwargs(st.line_width, st.marker_size, spec)
        if spec and spec.get("color_by") is not None:  # wave 53: colour by column on this axis too
            turned = isinstance(ax2, TransposedAxes)
            cx, cy = (yv, xv) if turned else (xv, yv)
            real = ax2.real if turned else ax2
            artists.append(draw_color_scatter(fig, real, cx, cy, label, spec, st))
            continue
        if "color" not in kw:
            kw["color"] = f"C{(color_offset + i) % 10}"
        line, color = draw_marked_series(ax2, xv, yv, label, kw, spec)  # bars here too
        _apply_fill(ax2, *fill_xy(line, xv, yv, spec), series, i, spec, color)
        artists.append(line)
    order.close()  # the curves end here: the error bars below are not a curve's
    apply_error_bars(ax2, xv, series, error_spans, artists, series_styles)
    order.apply()
    resolved_y_scale = resolve_axis_scale(y_scale, False)
    apply_axis_scale(ax2, "y", resolved_y_scale, y_fmt)
    apply_tick_steps(ax2, None, y_step, "linear", resolved_y_scale, ("X", "Y2"))
    apply_tick_formats(ax2, None, y_fmt)
    if not log and percent_on(series_styles):
        ax2.set_ylim(*PERCENT_LIM)  # a 100 % stack on the secondary axis runs 0 to 100
    # A value inside the secondary axis' own break is named too, on the stacked totals just drawn.
    apply_line_cut_note(
        ax2, xv, series, series_styles, error_spans, y_fmt, resolved_y_scale, prefix=Y2_NOTE_PREFIX
    )
    if y_label:
        ax2.set_ylabel(y_label)
        if not isinstance(ax2, TransposedAxes):  # turned, it lies along the top
            read_downward(ax2.yaxis.label)  # as the canvas draws a right title, and Origin
    # Mirrors calc.figure_overrides._apply_overrides's `if ticks.get("minor"):
    # ax.minorticks_on()` for the primary axes -- the secondary axes gets
    # NO other override, per this function's own "NO overrides sweep" doc.
    minor_ticks_on(ax2, minor_ticks)
    return artists


def render_with_secondary_axis(
    fig: Any,
    ax: Any,
    xv: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    y2_mask: Sequence[bool],
    *,
    st: FigureStyle,
    ov: Mapping[str, Any],
    x_log: bool,
    y_log: bool,
    x_scale: str | None,
    y_scale: str | None,
    title: str,
    x_label: str,
    y_label: str,
    x_fmt: Mapping[str, Any] | None,
    y_fmt: Mapping[str, Any] | None,
    x_step: float | None,
    y_step: float | None,
    y2_label: str,
    y2_scale: str | None,
    y2_fmt: Mapping[str, Any] | None,
    y2_step: float | None,
    error_spans: Sequence[Mapping[str, Any] | None] | None = None,
    extra_y: Sequence[Mapping[str, Any]] = (),
) -> list[Any]:
    """The twinx orchestration ``calc.figure._render_impl`` dispatches to
    when ``y2_mask`` has at least one ``True`` entry: split ``series`` by
    axis, draw the primary subset via the UNCHANGED
    :func:`quantized.calc.figure.draw_series_axes` (byte-identical to a
    primary-only request for its own subset -- title/labels/spines/grid/
    the override sweep/x_lim/y_lim all still apply to it there), draw the
    y2 subset via :func:`draw_secondary_axes` on a fresh ``ax.twinx()``,
    then REBUILD one combined legend on the primary axes from both axes'
    series, in display (``y_keys``) order -- the canvas legend's order -- under
    the ``legend`` override's placement/title when there is one, else when
    there is more than one series (see :func:`_combined_legend`).

    ``ov["y2_lim"]`` (fail-soft: absent = autoscale), when present, fixes
    the secondary axis range the SAME way ``x_lim``/``y_lim`` fix the
    primary one (see ``calc.figure_overrides``) -- applied directly here
    rather than through ``_apply_overrides``, since that function only
    ever targets a single axes.

    ``ov["region_shades"]`` tagged ``axis: 1`` (export-fidelity gap,
    2026-08-11) are pre-stripped from the ``ov`` handed to the primary
    ``draw_series_axes`` call below and applied to ``ax2`` directly instead,
    via the SAME ``figure_decor._apply_region_shades`` -- the exact
    ``y2_lim`` precedent one paragraph up, for the same reason
    (``_apply_overrides`` only ever sees ``ax``, never ``ax2``, which does
    not exist until this function creates it). See ``figure_decor.py``'s
    module header for the full reasoning, including the axis-1-without-a-
    real-y2-axis fallback this split preserves.

    A ``twinx()`` axes re-adds its own right spine; kept visible even when
    the primary axes hid its own (``draw_series_axes``'s ``box_on``
    branch), or a real secondary axis would read as absent.

    Returns the combined artist list (primary artists, then y2 artists) --
    the figure-hitmap collector (``figure_hitmap.collect_map``) appends y2
    boxes after the primary ones, so a y2 series' ``series:N`` hitmap index
    is its position AFTER all primary series, not its original ``y_keys``
    display position. Accepted as-is: the client (``lib/previewmap.ts``)
    already treats every ``series:*`` id as a plain, non-draggable hit box
    ("per-series styles live on the plot side"), so the index doesn't drive
    any interaction -- only whether SOMETHING is hit-testable there.

    ``extra_y`` (gap audit 4 G11): Y3, Y4, ... -- each a mapping with a
    ``mask`` parallel to ``series`` plus its label/scale/fmt/step/lim/color,
    drawn by :mod:`quantized.calc.figure_multi_y` on further twins pushed
    outward slot by slot. An extra axis wins over a ``y2_mask`` entry. With
    extra axes but no Y2 series the twin above is kept (the inset and the
    shades expect it) but drawn as nothing.
    """
    defer_bars(fig)  # colour bars beside the twins wait for the final layout (figure_scale_bars)
    axis_of = _axis_of(y2_mask, extra_y, len(series))
    primary, primary_styles, _, _ = _split_by_mask(series, series_styles, [a != 0 for a in axis_of])
    y2_mask = [a == 1 for a in axis_of]
    _, _, y2_series, y2_styles = _split_by_mask(series, series_styles, y2_mask)
    # Each series' error bars ride to the axes it is drawn on (the screen draws
    # them on both); `error_spans` is parallel to `series`, like `y2_mask`.
    given = list(error_spans or [])
    spans = [given[i] if i < len(given) else None for i in range(len(series))]
    primary_spans = [s for s, a in zip(spans, axis_of, strict=False) if a == 0]
    y2_spans = [s for s, on_y2 in zip(spans, y2_mask, strict=False) if on_y2]
    # Export-fidelity gap (2026-08-11): axis-1 region shades belong on ax2,
    # which does not exist yet -- strip them from the ov the primary
    # draw_series_axes call below sees (unless there are none, in which case
    # `ov` is passed through UNCHANGED so a render with no y2-tagged shades
    # stays byte-identical to before this feature existed).
    primary_shades, secondary_shades = _split_region_shades_by_axis(ov.get("region_shades"))
    if not y2_series:  # no real Y2 axis: axis-1 shades stay primary, as on a plain figure
        primary_shades, secondary_shades = list(ov.get("region_shades") or []), []
    primary_ov = ov if not secondary_shades else {**ov, "region_shades": primary_shades}
    # The magnifier inset shows BOTH axes' series, so it is drawn below once
    # the twin exists (calc.figure_inset), not by the primary-only pass.
    # The graph layers too: over the twin, so no y2 curve draws across them.
    primary_ov = {k: v for k, v in primary_ov.items() if k not in ("inset", "layers")}
    artists = draw_series_axes(  # turned when ANY series, either axis, is horizontal
        fig, oriented(ax, series_styles, bool(ov.get("exchange_xy"))), xv, primary,
        st=st, ov=primary_ov, x_log=x_log, y_log=y_log, x_scale=x_scale, y_scale=y_scale,
        title=title, x_label=x_label, y_label=y_label,
        series_styles=primary_styles, error_spans=primary_spans,
        x_fmt=x_fmt, y_fmt=without_opposite(y_fmt) if y2_series else y_fmt,
        x_step=x_step, y_step=y_step,
    )
    ax2 = oriented(ax, series_styles, bool(ov.get("exchange_xy"))).twinx()  # turned: along the top
    # ov["ticks"]["minor"] already covers "is EITHER axis log" (the frontend
    # folds a log y2Scale into the same single flag -- lib/exportFigureCommand
    # .ts's runExportFigureCommand) -- thread just that bit to the secondary
    # axes too, not the whole ov dict (see draw_secondary_axes's own doc).
    ticks = ov.get("ticks")
    minor_ticks = (ticks or {}).get("minor")
    y2_artists = draw_secondary_axes(
        fig, ax2, xv, y2_series,
        st=st, series_styles=y2_styles, y_scale=y2_scale, y_label=y2_label,
        y_fmt=y2_fmt, y_step=y2_step, color_offset=len(primary),
        minor_ticks=minor_ticks, error_spans=y2_spans,
    )
    if y2_series:
        ax2.spines["right"].set_visible(True)
        apply_axis_titles(fig, {"y2": ax2}, ov.get("axis_titles"))  # the y2 title's Format + drag
    else:
        ax2.set_axis_off()
    y2_lim = ov.get("y2_lim") if y2_series else None
    if y2_lim is not None:
        lo, hi = y2_lim
        # A side <= 0 on a log or reciprocal y2 is auto, as on the primary axes.
        ax2.set_ylim(*drawable_lim(
            ax2, "y", None if lo is None else float(lo), None if hi is None else float(hi)
        ))
    if y2_series:
        apply_axis_style(ax2, "y", y2_fmt, side="right", grid_alpha=st.grid_alpha)
    # After the y2 limits (audit #11): a shade's log-floor clamp and its
    # off-scale warning read the FINAL secondary range.
    _apply_region_shades_under(ax, ax2, secondary_shades)
    if y2_series:
        _apply_ref_lines(ax2, ov.get("ref_lines"), y2=True, first=ax)
    y2_drops: list[DropLine] = []
    specs = y2_styles or [None] * len(y2_series)
    for (_, y), spec, art in zip(y2_series, specs, y2_artists, strict=False):
        collect_drop(y2_drops, xv, np.asarray(y, dtype=float), spec, artist_color(art), art)
    apply_axis_fills(ax2)  # a fill down to the axis or to a value needs the final limits
    apply_bar_values(ax2)
    apply_drop_lines(ax2, y2_drops)  # N6: to the secondary axes' final bottom / left edge
    if ov.get("inset"):  # the inset's secondary-axis curves draw no rug: said, not skipped
        warn_marks_not_drawn(y2_styles, "the inset's secondary axis", ("rug",))
    apply_inset(
        ax, artists, ov, resolve_axis_scale(x_scale, x_log), resolve_axis_scale(y_scale, y_log),
        st.grid_alpha, twin=(ax2, y2_artists, resolve_axis_scale(y2_scale, False)),
        styles=primary_styles,
    )
    extras = _draw_extras(
        fig, ax, xv, series, series_styles, spans, axis_of, extra_y,
        st=st, first_pt=slot_pt(y2_fmt) if y2_series else 0.0,
        color_offset=len(primary) + len(y2_series), minor_ticks=minor_ticks,
    )
    off = hidden_sides(x_fmt, y_fmt, y2_fmt, has_y2=bool(y2_series))
    own_sides(ax, ax2, [twin for twin, _ in extras], off, has_y2=bool(y2_series))
    if ov.get("x_lim") is None:  # half a slot before the first and after the last bar
        bar_room(ax, ax2, *(twin for twin, _ in extras))
    twins = {1: ax2} if y2_series else {}
    twins.update(zip(sorted({a for a in axis_of if a >= 2}), (t for t, _ in extras), strict=False))
    interleave_curves({0: ax, **twins}, axis_of)  # curves of Y1/Y2 interleaved as on screen
    apply_layers(extras[-1][0] if extras else ax2, ov)  # over every twin's curves
    groups = [artists, y2_artists, *(arts for _, arts in extras)]
    _combined_legend(fig, ax, st, ov, groups, axis_of, n_series=len(series))
    clear_right_axes(fig, ax, [ax2, *(twin for twin, _ in extras)])  # off the right axes' numbers
    raise_legends([ax, ax2, *(twin for twin, _ in extras)])  # legends above every axis' curves
    return [a for g in groups for a in g]


def _axis_of(
    y2_mask: Sequence[bool], extra_y: Sequence[Mapping[str, Any]], n: int
) -> list[int]:
    """Each series' axis: 0 = Y1, 1 = Y2, 2 + k = ``extra_y[k]`` (which wins)."""
    out = [1 if i < len(y2_mask) and y2_mask[i] else 0 for i in range(n)]
    for k, spec in enumerate(extra_y):
        for i, on in enumerate(list(spec.get("mask") or [])[:n]):
            if on:
                out[i] = 2 + k
    return out


def _draw_extras(
    fig: Any, ax: Any, xv: NDArray[np.float64],
    series: Sequence[tuple[str, ArrayLike]],
    series_styles: Sequence[Mapping[str, Any] | None] | None,
    spans: list[Mapping[str, Any] | None],
    axis_of: list[int],
    extra_y: Sequence[Mapping[str, Any]],
    **kw: Any,
) -> list[tuple[Any, list[Any]]]:
    if not extra_y:
        return []
    with heavy_imports("quantized.calc.figure_multi_y"):
        from quantized.calc.figure_multi_y import draw_extra_axes

    subsets = []
    for k, spec in enumerate(extra_y):
        mask = [a == 2 + k for a in axis_of]
        _, _, sub, sub_styles = _split_by_mask(series, series_styles, mask)
        if sub:  # an axis with no series is not drawn (the canvas draws none)
            # A share is Y and Y2 only: a further axis keeps true values, as the canvas.
            sub_styles = [
                {k: v for k, v in s.items() if k != "stack_percent"} if s else s
                for s in sub_styles or []
            ] or sub_styles
            own = [s for s, on in zip(spans, mask, strict=False) if on]
            subsets.append((spec, sub, sub_styles, own))
    return draw_extra_axes(fig, ax, xv, subsets, draw_axis=draw_secondary_axes, **kw)


def _display_order(groups: Sequence[list[Any]], axis_of: Sequence[int]) -> list[Any]:
    """Interleave each axis' per-series artists back into request (display)
    order -- the order the canvas legend lists them in. Falls back to the axes
    in turn if the counts do not line up with ``axis_of``."""
    flat = [a for g in groups for a in g]
    counts = [list(axis_of).count(k) for k in range(len(groups))]
    if len(flat) != len(axis_of) or counts != [len(g) for g in groups]:
        return flat
    its = [iter(g) for g in groups]
    return [next(its[k]) for k in axis_of]


def _combined_legend(
    fig: Any,
    ax: Any,
    st: FigureStyle,
    ov: Mapping[str, Any],
    groups: Sequence[list[Any]],
    axis_of: Sequence[int],
    *,
    n_series: int,
) -> None:
    """ONE legend on the primary axes listing every series of BOTH axes, in
    display order. With a ``legend`` override (every app request carries one)
    it keeps that override's placement/title/show -- before, the override path
    built the legend from the primary axes alone and the y2 series vanished
    from it, while the canvas legend lists them (``tests/fixtures/wire/
    y2_legend.json``). Without one, the preset legend for more than one series."""
    legend = ov.get("legend")
    if legend is None:
        if n_series <= 1:
            return
        kw: dict[str, Any] | None = {
            "frameon": st.legend_box, "fontsize": st.legend_font_size, "loc": st.legend_location,
        }
    else:
        kw = legend_kwargs(fig, ax, st, legend, n_series=n_series)
    existing = ax.get_legend()
    if existing is not None:
        existing.remove()
    if kw is None:
        return
    ordered = _display_order(groups, axis_of)
    tag_series_slots(ordered)  # display slots across BOTH axes (figure_legend_order)
    handles = [h for h in ordered if not str(h.get_label()).startswith("_")]
    draw_legend(ax, ov, kw, handles)
    # The rebuilt legend lost the font applied before it.
    apply_text_fonts(ax, ov.get("text_fonts"))
