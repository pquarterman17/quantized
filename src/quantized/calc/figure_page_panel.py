"""Draw one panel of a figure page into its axes (split out of ``figure_page``, module ceiling).

``draw_panel`` is ``draw_series_axes`` (single axes) normally, or
``figure_y2.render_with_secondary_axis`` (a real ``Axes.twinx()``) when a channel is on the
secondary axis. ``f`` is the page's Origin scale (``figure_page_scale``): when set, the panel's
Origin-sized series, notes, shapes and text are drawn at Origin's points times ``f``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import TYPE_CHECKING, Any

import numpy as np

from quantized.calc import figure_page_scale as fps
from quantized.calc.figure import draw_series_axes
from quantized.calc.figure_greyscale import apply_greyscale
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_marks import drop_size_by
from quantized.calc.figure_page_block import draw_block
from quantized.calc.figure_page_caption import add_panel_caption
from quantized.calc.figure_page_stat import mark_stat_axes, scale_glyphs
from quantized.calc.figure_page_text_scale import scaled_notes, scaled_stat_notes
from quantized.calc.figure_styles import FigureStyle
from quantized.heavy_import import heavy_imports

if TYPE_CHECKING:
    from quantized.calc.figure_page import PagePanel

__all__ = ["draw_panel"]


def draw_panel(
    fig: Any, ax: Any, p: PagePanel, st: FigureStyle, f: float | None = None, text_s: float = 1.0
) -> None:
    """Draw one panel's series into ``ax`` -- ``draw_series_axes`` (single
    axes) normally, or ``figure_y2.render_with_secondary_axis`` (a real
    ``Axes.twinx()``) when ``p.y2_mask`` marks at least one channel for the
    secondary axis (GUI_INTERACTION #12 slice 4c) -- mirrors
    ``calc.figure._render_impl``'s own ``has_y2`` dispatch verbatim, so a
    doubleY panel on a page looks exactly like its single-figure export.

    Never called for a faceted panel (``p.facets is not None``) -- that
    branch is handled entirely by ``calc.figure_page_facets.
    draw_facet_panel_cell`` in ``_build_page_figure``'s own loop above,
    which draws a real vector sub-grid instead of a single Axes.

    ``text_s`` is the page's band scale: the panel's free notes shrink by it
    (``figure_page_text_scale``)."""
    if p.block is not None:
        draw_block(fig, ax, p.block, p.title, st)
        return
    if p.stat is not None:
        _draw_stat_panel(fig, ax, p, st, f, text_s)
        return
    # Rich-text guard (GOTO #5) on every user string; see figure.py.
    series = [(safe_mathtext_label(label), y) for label, y in p.series]
    ov = dict(p.overrides or {})
    base = float(ov.get("font_size", st.font_size))
    # Origin's text at its fixed size first: the band scale then shrinks ALL of it
    if f is not None:
        ov = fps.panel_overrides(ov, p.origin_text, f, base)
    if text_s < 1.0 and ov.get("annotations"):
        ov["annotations"] = scaled_notes(ov["annotations"], base, text_s)
    xv = np.asarray(p.x, dtype=float)
    title = safe_mathtext_label(p.title)
    x_label = safe_mathtext_label(p.x_label)
    y_label = safe_mathtext_label(p.y_label)
    # P3.3 review fix (F1): same one-line transform calc.figure._render_impl
    # applies for the single-figure route -- see PagePanel.greyscale's doc.
    # The screen's multi-panel cells do not size points: omit size-by, warned.
    styles: Sequence[Mapping[str, Any] | None] | None = drop_size_by(p.series_styles, "page panels")
    if f is not None:
        styles = fps.scale_styles(styles, f)
    if p.greyscale:
        styles = apply_greyscale(styles, len(series))
    y2_mask = list(p.y2_mask) if p.y2_mask is not None else [False] * len(series)
    if any(y2_mask):
        # Lazy import: mirrors calc.figure._render_impl's own lazy import of
        # this module -- keeps the twinx orchestration out of this module's
        # top-level import list.
        with heavy_imports("quantized.calc.figure_y2"):
            from quantized.calc.figure_y2 import render_with_secondary_axis

        render_with_secondary_axis(
            fig, ax, xv, series, styles, y2_mask,
            st=st, ov=ov, x_log=p.x_log, y_log=p.y_log,
            x_scale=p.x_scale, y_scale=p.y_scale,
            title=title, x_label=x_label, y_label=y_label,
            x_fmt=p.x_fmt, y_fmt=p.y_fmt, x_step=p.x_step, y_step=p.y_step,
            y2_label=safe_mathtext_label(p.y2_label), y2_scale=p.y2_scale,
            y2_fmt=p.y2_fmt, y2_step=p.y2_step, error_spans=p.error_spans,
        )
        if f is not None:
            fps.apply_ticks(fig, ax, p.origin_text, base)
        add_panel_caption(ax, p.caption, st)
        return
    draw_series_axes(
        fig,
        ax,
        xv,
        series,
        st=st,
        ov=ov,
        x_log=p.x_log,
        y_log=p.y_log,
        x_scale=p.x_scale,
        y_scale=p.y_scale,
        title=title,
        x_label=x_label,
        y_label=y_label,
        series_styles=styles,
        error_spans=p.error_spans,
        x_fmt=p.x_fmt,
        y_fmt=p.y_fmt,
        x_step=p.x_step,
        y_step=p.y_step,
    )
    if f is not None:  # before the page's band scale, which shrinks the tick labels with the titles
        fps.apply_ticks(fig, ax, p.origin_text, base)
    add_panel_caption(ax, p.caption, st)


def _draw_stat_panel(
    fig: Any, ax: Any, p: PagePanel, st: FigureStyle, f: float | None, text_s: float = 1.0
) -> None:
    """A statistics panel: the statplot figure's own drawing (``draw_statplot_axes``) in its
    axes, under the page's style (text and line sizes are the page's, scaled with it)."""
    with heavy_imports("quantized.calc.figure_statplots"):
        from quantized.calc.figure_statplots import draw_statplot_axes

    args = dict(p.stat or {})
    notes = scaled_stat_notes(args.pop("notes", None), text_s)  # text and lines, in axes units
    y_range = args.pop("y_range", None)
    args["box_layout"] = fps.scale_box_layout(
        args.get("box_layout"), f, st.font_size, fps.tick_pt(p.origin_text)
    )  # F-887
    draw_statplot_axes(ax, args.pop("kind"), args.pop("data"), args.pop("labels", None), st, **args)
    if notes:
        with heavy_imports("quantized.calc.figure_stat_notes"):
            from quantized.calc.figure_stat_notes import draw_notes
        if y_range:  # the span the canvas drew, so a note stands at its value
            ax.set_ylim(*y_range)
        draw_notes(fig, ax, notes)
    mark_stat_axes(ax)  # its category labels are fitted into the page last (figure_page_stat)
    scale_glyphs(ax, fig.get_figwidth(), st.fig_width_in)
    if f is not None:
        fps.apply_ticks(fig, ax, p.origin_text, st.font_size)

