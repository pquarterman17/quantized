"""Publication rendering for statistical plots: box / violin / Q-Q / histogram.

ORIGIN_GAP_PLAN #16 (export half). Pure layer: grouped/1-D data in -> image
bytes out. matplotlib's ``boxplot`` / ``violinplot`` compute the same stats as
``calc.statplots`` (linear-interp quartiles + Tukey whiskers; gaussian_kde
violins), and the Q-Q reference line + histogram binning come straight from
``calc.statplots``, so the exported figure and the interactive stage show
identical statistics. Shares ``render_figure``'s style presets and formats.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.figure_axis_table import set_x_title
from quantized.calc.figure_box_draw import draw_boxes
from quantized.calc.figure_box_looked import curved_boxes, looked_boxes, point_looks
from quantized.calc.figure_category_axis import style_category_axis
from quantized.calc.figure_cdf import draw_cdf
from quantized.calc.figure_count_labels import thinned_counts
from quantized.calc.figure_dist2 import DIST2_KINDS, render_dist2_figure
from quantized.calc.figure_dist3 import DIST3_KINDS, render_dist3_figure
from quantized.calc.figure_fonts import font_family_rc
from quantized.calc.figure_group_notes import add_caveat, annotate_top_counts, mark_empty_slots
from quantized.calc.figure_hist_multi import draw_histogram_multi, draw_histogram_one, is_multi
from quantized.calc.figure_hist_opts import legend_row_pad, lift_title, uses_options
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_qq import QQ_KINDS, draw_qq, qq_options_apply
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_rug import draw_rug
from quantized.calc.figure_star_room import grow_for_stars
from quantized.calc.figure_stat_colors import check_aligned, color_boxes, color_violins
from quantized.calc.figure_stat_comparisons import draw_comparisons
from quantized.calc.figure_stat_dots import flier_props
from quantized.calc.figure_stat_groups import clean_groups_with_indices
from quantized.calc.figure_stat_inset import draw_stat_inset
from quantized.calc.figure_stat_marks import overlay_summary, resolve_marks, scatter_points
from quantized.calc.figure_stat_page_marks import (
    draw_page_marks,
    hide_out_of_range_brackets,
    outside_legend_pad,
)
from quantized.calc.figure_stat_positions import positions_or_slots
from quantized.calc.figure_stat_right_axis import add_right_axis, right_spaced
from quantized.calc.figure_stat_small import shrink_for_small_figure
from quantized.calc.figure_statplots_means import draw_connect_lines
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_text_fonts import style_figure
from quantized.calc.figure_violin_look import draw_violin_marks, draw_violins
from quantized.calc.statplots import box_stats as _box_stats
from quantized.calc.statplots_inset import inset_refusal
from quantized.calc.statplots_log import log_options, positive_groups

__all__ = ["STATPLOT_KINDS", "draw_statplot_axes", "render_statplot_figure"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
# "strip" (JMP_GAP J5 #3): a points-only categorical plot, same category
# slots as box/violin but no quartile/whisker glyph -- always scatters jittered
# points, optionally overlaid with a mean+-95% CI marker (#2).
STATPLOT_KINDS = ("box", "violin", "qq", "probability", "histogram", "strip", "cdf",
                  *DIST2_KINDS, *DIST3_KINDS)
_GROUPED = ("box", "violin", "strip")


def render_statplot_figure(
    kind: str,
    data: list[ArrayLike] | ArrayLike,
    *,
    labels: list[str] | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    dist: str = "norm",
    bins: str | int = "fd",
    fit: str | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    show_points: bool = False,
    point_row_indices: list[list[int]] | None = None,
    show_mean_ci: bool = False,
    show_connect_means: bool = False,
    show_n: bool = False,
    caveat: str | None = None,
    connect_breaks: list[bool] | None = None,
    marks: dict[str, Any] | None = None,
    axis_style: dict[str, Any] | None = None,
    y_domain: tuple[float, float] | list[float] | None = None,
    colors: list[str | None] | None = None,
    comparisons: dict[str, Any] | None = None,
    svg_text_as_paths: bool = False,  # glyphs as outlines -- see savefig_bytes
    cdf: dict[str, Any] | None = None,
    rug: dict[str, Any] | None = None,
    dist2: dict[str, Any] | None = None,
    text_fonts: Mapping[str, Any] | None = None,  # legend / plot-title font (figure_text_fonts)
    inset: Mapping[str, Any] | None = None,  # magnifier inset (calc.statplots_inset)
    page_marks: dict[str, Any] | None = None,  # an Origin page's legend + stars
    x_positions: list[float] | None = None,  # box x of an Origin page (figure_stat_positions)
    box_layout: Mapping[str, Any] | None = None,  # {looks, span}: figure_box_look, the axis span
) -> bytes:
    """Render a statistical plot to image bytes.

    - ``box`` / ``violin`` / ``strip`` — ``data`` is a list of groups;
      ``labels`` names them. ``strip`` (JMP_GAP J5 #3) is points-only, no
      box/violin glyph.
    - ``qq`` / ``probability`` — ``data`` is one sample vs ``dist`` quantiles
      with a least-squares reference line.
    - ``histogram`` — one sample with a numpy bin rule (``bins``) and an
      optional distribution-fit overlay (``fit``, e.g. ``"norm"``).

    ``show_points`` (``box``/``strip``, JMP_GAP J5 #1) scatters each group's
    raw finite values, jittered horizontally with the SAME deterministic
    ``(row_index, category)`` hash the interactive canvas uses
    (``calc.statplots.deterministic_jitter``) — ``point_row_indices``
    supplies each group's ORIGINAL dataset row indices, parallel to ``data``;
    a missing or length-mismatched entry falls back to a plain 0..n-1
    sequence for that group (never crashes, just loses jitter identity with
    the screen for that group). ``show_mean_ci`` (``box``/``strip``,
    JMP_GAP J5 #2) overlays a diamond marker at the group mean with a 95%
    t-based CI whisker (``calc.statplots.box_stats``'s ``sem``/``ci_lo``/
    ``ci_hi`` — the SAME numbers the interactive stage reads), replacing
    ``boxplot``'s own tiny mean-triangle marker for ``box`` so there's only
    one mean glyph on screen. ``show_connect_means`` (``box``/``strip``,
    JMP_GAP J5 residual) draws a dashed line through each group's mean, in
    on-screen category order — the "interaction plot" read for a grouped
    box/strip plot (reads the SAME ``box_stats`` mean as ``show_mean_ci``,
    never a second computation).

    EMPTY groups (P2.6 box 2) are allowed for the grouped kinds, as long as
    at least one group has a finite value: an empty group keeps its category
    tick and gets an ``n=0`` marker instead of a glyph -- a declared level with
    no usable data is shown as missing, never closed up. ``show_n`` adds the
    per-group ``n=K`` annotation on a secondary top axis; ``caveat`` (the
    frontend's small-n / unbalanced-groups caveat, verbatim) becomes a
    one-line footnote. All three are ``calc.figure_group_notes``.
    ``connect_breaks`` (parallel to ``data``) lifts the connect-means line
    before a group whose HIDDEN empty level preceded it.

    ``marks`` (P2.6 box 1, ``box``/``strip``/``violin``): the raw-point,
    jitter, summary-marker and error-bar options -- keyword arguments of
    ``calc.figure_stat_marks.resolve_marks`` (``points``, ``jitter_width``,
    ``summary``, ``error_bars``). ``axis_style``: the category-axis options,
    keyword arguments of ``calc.figure_category_axis.style_category_axis``
    (``rotation``, ``wrap``, ``tiered``); a two-tier nested axis carries the
    x title under its outer tier. Both ``None`` = the output before them.

    ``y_domain`` (P2.6 review finding 2): an explicit ``(lo, hi)`` y-axis
    range, applied with ``ax.set_ylim`` after every group/mark artist is
    drawn. The canvas's own value-axis domain (``Stage/statDrawMarks.
    boxValueDomain``/``stripValueDomain``) deliberately spans every raw
    datum -- fliers, hidden points -- so toggling a mark never rescales the
    interactive plot; matplotlib's own autoscale instead fits only what it
    actually drew, which is narrower whenever a mark is hidden. Sending the
    canvas's range here makes the export match it exactly rather than
    reconciling two different autoscale rules. ``None`` (default) = today's
    autoscale-to-drawn-artists behaviour, byte-identical.

    ``colors`` (P1.4 Color-by, ``calc.figure_stat_colors.level_colors``;
    grouped kinds, parallel to ``data``): each group's glyph colour -- the box
    or violin body, fill and edge, and its points. ``None`` = unchanged.

    ``comparisons`` (gap audit 8 lane SIG; grouped kinds): significance brackets /
    compact letters, already laid out by the client
    (``calc.figure_stat_comparisons``). ``None`` = unchanged; any other kind refuses.

    ``cdf`` (``kind="cdf"``, ``data`` = a list of columns): ``{"y": "proportion" |
    "count", "band": bool}`` -- the ECDF steps, an optional DKW band and, with
    ``fit``, a fitted CDF per column (``calc.figure_cdf``). ``rug``
    (``histogram`` / ``cdf``): ``{"length", "opacity"}`` draws one tick per
    finite value along the X axis (``calc.figure_rug``). Both refuse any other
    kind; ``None`` = unchanged.

    ``dist2`` (``calc.figure_dist2`` / ``figure_dist3``): the marginal's
    ``{"kind"}``, the ridgeline's ``{"overlap", "bw"}``, the half / split violin's
    ``{"style", "slots", "sides", ...}``, the paired ``{"ci"}``, the lollipop's
    ``{"stat", "sort"}``, or a multi-column histogram's ``{"stack"}``; ``marginal``
    takes ``data = [xs, ys]``, ``ridgeline`` one list per group.

    ``dpi`` defaults to the style preset's calibrated resolution when not
    given (``None``), same as ``calc.figure``'s ``resolved_dpi`` convention;
    the preset's box-tick convention (``xtick.top``/``ytick.right`` mirrored
    when the preset draws a closed box) is honored too.
    """
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if kind not in STATPLOT_KINDS:
        raise ValueError(f"kind must be one of {STATPLOT_KINDS}")
    if comparisons and kind not in _GROUPED:
        raise ValueError(f"significance marks apply to {_GROUPED}, not {kind!r}")
    if page_marks and kind not in _GROUPED:
        raise ValueError(f"an Origin page's legend and stars apply to {_GROUPED}, not {kind!r}")
    if inset is not None:  # the one predicate the screen's note and the route's 422 call too
        why = inset_refusal(
            kind, nested=bool((axis_style or {}).get("tiered")),
            broken=bool((dist2 or {}).get("breaks")),
            x=inset.get("x"), domain_x=(inset.get("domain") or {}).get("x"),
        )
        if why:
            raise ValueError(why)
    if cdf is not None and kind != "cdf":
        raise ValueError("cdf options apply to kind 'cdf' only")
    if rug and kind not in ("histogram", "cdf"):
        raise ValueError("rug marks apply to 'histogram' and 'cdf' plots only")
    own = (*DIST2_KINDS, *DIST3_KINDS, "histogram")
    if dist2 is not None and not (qq_options_apply(dist2) if kind in QQ_KINDS else kind in own):
        raise ValueError(f"these options do not apply to kind {kind!r}")
    if kind in DIST3_KINDS:
        return render_dist3_figure(
            kind, data, labels, dist2, fmt=fmt, style=style, title=title, x_label=x_label,
            y_label=y_label, dpi=dpi, width_in=width_in, height_in=height_in, colors=colors,
            svg_text_as_paths=svg_text_as_paths, text_fonts=text_fonts,
        )
    if kind in DIST2_KINDS:
        return render_dist2_figure(
            kind, data, labels, dist2, fmt=fmt, style=style, bins=bins, title=title,
            x_label=x_label, y_label=y_label, dpi=dpi, width_in=width_in, height_in=height_in,
            colors=colors, svg_text_as_paths=svg_text_as_paths, text_fonts=text_fonts,
        )
    log, dist2, cdf = log_options(kind, (text_fonts or {}).get("axes"), dist2, cdf)  # a log axis
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    figsize = (width_in or st.fig_width_in, height_in or st.fig_height_in)
    rc: dict[str, Any] = {
        **font_family_rc(st),
        "font.size": st.font_size,
        "axes.labelsize": st.font_size,
        "axes.titlesize": st.title_font_size,
        # Mirror ticks onto the top/right spines whenever the preset draws a
        # closed box (matches calc.figure's convention; matplotlib's default
        # leaves top/right bare even with the full rectangular border).
        "xtick.top": st.box_on,
        "ytick.right": st.box_on,
    }

    with render_scope(rc):
        fig = new_figure(figsize=figsize)
        ax = fig.subplots()
        rect: list[Any] = []
        draw_statplot_axes(
            ax, kind, data, labels, st, dist=dist, bins=bins, fit=fit, title=title,
            x_label=x_label, y_label=y_label, y_domain=y_domain, inset=inset,
            between=lambda: rect.append(add_caveat(fig, caveat)),  # before the title
            show_points=show_points, point_row_indices=point_row_indices,
            show_mean_ci=show_mean_ci, show_connect_means=show_connect_means, show_n=show_n,
            connect_breaks=connect_breaks, marks=marks, axis_style=axis_style, colors=colors,
            comparisons=comparisons, cdf=cdf, rug=rug, hist_opts=dist2, page_marks=page_marks,
            x_positions=x_positions, box_layout=box_layout, log=log and kind == "violin",
        )
        shrink_for_small_figure(ax, figsize[0])  # a 3.5 in column's glyphs (figure_stat_small)
        style_figure(fig, text_fonts)  # before the layout: a big title takes room from the plot
        lift_title(ax)
        fig.tight_layout(rect=rect[0])  # None = the default layout
        grow_for_stars(ax)  # room for the page stars outside their brackets (figure_star_room)
        return savefig_bytes(fig, fmt, dpi=resolved_dpi, svg_text_as_paths=svg_text_as_paths)


def draw_statplot_axes(
    ax: Any,
    kind: str,
    data: list[ArrayLike] | ArrayLike,
    labels: list[str] | None,
    st: Any,
    *,
    dist: str = "norm",
    bins: str | int = "fd",
    fit: str | None = None,
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    y_domain: tuple[float, float] | list[float] | None = None,
    inset: Mapping[str, Any] | None = None,
    between: Any = None,
    **draw: Any,
) -> None:
    """ONE statistical plot into ``ax``: what ``render_statplot_figure`` draws in its own figure and
    ``figure_page_panel`` inside a page panel, so the two cannot differ. Runs inside the caller's
    ``render_scope``; ``draw`` = ``_draw_statplot``'s keywords; ``between``: before the title."""
    right_of = draw.get("box_layout")  # F-967: groups on a right-hand Y (figure_stat_right_axis)
    data = right_spaced(data, kind, y_domain, right_of)
    title = safe_mathtext_label(title)
    x_label = safe_mathtext_label(x_label)
    y_label = safe_mathtext_label(y_label)
    # finding 8: the WRAP of `style_category_axis` measures the RAW labels (escaping changes counts)
    raw_labels = [str(g) for g in labels] if labels else None
    labels = [safe_mathtext_label(str(g)) for g in labels] if labels else labels

    def draw_on(a: Any, *, magnifier: bool = False) -> Any:  # the plot, or its inset's repeat
        kw = dict(draw)
        if magnifier:
            kw.update(show_n=False, comparisons=None, page_marks=None)
        return _draw_statplot(
            a, kind, data, labels, dist, bins, fit, st, raw_labels=raw_labels, **kw)

    outer = draw_on(ax)
    if y_domain is not None:
        ax.set_ylim(float(y_domain[0]), float(y_domain[1]))
    add_right_axis(ax, kind, len(data) if isinstance(data, list) else 0, y_domain, right_of)
    hide_out_of_range_brackets(ax)
    if inset is not None:
        draw_stat_inset(ax, inset, lambda a: draw_on(a, magnifier=True))
    if between is not None:
        between()
    if title:
        pad = outside_legend_pad(draw.get("page_marks")) or legend_row_pad(ax)  # a legend up there
        if pad is None:
            ax.set_title(title)
        else:
            ax.set_title(title, pad=pad)
    table = (draw.get("axis_style") or {}).get("table")
    set_x_title(ax, outer, x_label, table)  # a thinned axis says so
    if y_label:
        ax.set_ylabel(y_label)
    if not st.box_on:
        ax.spines["top"].set_visible(False)
        ax.spines["right"].set_visible(False)


def _draw_statplot(
    ax: Any,
    kind: str,
    data: list[ArrayLike] | ArrayLike,
    labels: list[str] | None,
    dist: str,
    bins: str | int,
    fit: str | None,
    st: Any,
    *,
    show_points: bool = False,
    point_row_indices: list[list[int]] | None = None,
    show_mean_ci: bool = False,
    show_connect_means: bool = False,
    show_n: bool = False,
    connect_breaks: list[bool] | None = None,
    marks: dict[str, Any] | None = None,
    axis_style: dict[str, Any] | None = None,
    raw_labels: list[str] | None = None,
    colors: list[str | None] | None = None,
    comparisons: dict[str, Any] | None = None,
    cdf: dict[str, Any] | None = None,
    rug: dict[str, Any] | None = None,
    hist_opts: dict[str, Any] | None = None,
    page_marks: dict[str, Any] | None = None,
    x_positions: list[float] | None = None,
    box_layout: Mapping[str, Any] | None = None,
    log: bool = False,
) -> Any | None:
    """Draw one panel. Returns the outer-tier axis of a two-tier nested
    category axis (the x title goes on it), else ``None``.

    ``raw_labels`` (P2.6 review finding 8): ``labels`` before the caller's
    own ``safe_mathtext_label`` escaping, threaded through to
    ``style_category_axis``'s wrap (see its own doc) -- unused everywhere
    else in this function, which still ticklabels boxplot/violinplot/strip
    from the sanitized ``labels`` as before."""
    if kind in _GROUPED:
        if not isinstance(data, list) or not data:
            raise ValueError(f"{kind} needs a non-empty list of groups")
        all_groups, all_idx = clean_groups_with_indices(data, point_row_indices)
        all_groups, all_idx = positive_groups(all_groups, all_idx) if log else (all_groups, all_idx)
        check_aligned(colors, len(all_groups), "group")
        span = (box_layout or {}).get("span") or len(all_groups)  # the axis runs 0.5 .. 0.5 + span
        all_ticks: list[float] = positions_or_slots(x_positions, len(all_groups), span)
        cat_labels = labels or [f"group {i + 1}" for i in range(len(all_groups))]
        empty = [g.size == 0 for g in all_groups]
        # Only FILLED slots get a glyph; an empty one keeps its tick (below).
        # With no empty slot these are the full lists and every call is the
        # one this function always made.
        filled = [i for i, e in enumerate(empty) if not e]
        groups = [all_groups[i] for i in filled]
        ticks = [all_ticks[i] for i in filled]
        row_indices = [all_idx[i] for i in filled]
        filled_labels = [cat_labels[i] for i in filled]
        tint = [colors[i] for i in filled] if colors is not None else None  # P1.4 Color-by
        mk = resolve_marks(
            kind, show_points=show_points, show_mean_ci=show_mean_ci, **(marks or {}),
        )
        if kind == "box":
            # A caller-provided summary marker replaces boxplot's own tiny
            # mean-triangle (showmeans) -- one mean glyph, not two.
            box_kw: dict[str, Any] = {
                "showmeans": mk.box_showmeans, "showfliers": mk.fliers,
                "patch_artist": tint is not None, "flierprops": flier_props(ax),
            }
            if mk.box_width is not None:
                box_kw["widths"] = mk.box_width
            positioned = any(empty) or x_positions is not None
            if positioned:
                # boxplot sizes boxes from the spread of the positions it is GIVEN
                # (clip(0.15*ptp, 0.15, 0.5)); pass the width the full axis would get,
                # so where the empty slots fall cannot change every box's width.
                box_kw.setdefault(
                    "widths",
                    0.6 if x_positions is not None
                    else float(np.clip(0.15 * (len(all_ticks) - 1), 0.15, 0.5)),
                )
            tk = positioned and all_ticks
            parts = draw_boxes(ax, groups, ticks, labels, tk, mk.box_rule, box_kw)
            if tint is not None:
                color_boxes(parts, tint)
            looked_boxes(ax, parts, box_layout, groups, ticks, mk.box_rule)  # item 53
        elif kind == "violin":
            # A new-style request draws the screen's glyph width (the points'
            # jitter is scaled to it); matplotlib's own default is 0.5. Its
            # inner glyph is the box's (q1-q3 bar + median dot, drawn below
            # once the stats exist); only a legacy request keeps matplotlib's
            # mean + extrema lines.
            vparts = draw_violins(ax, groups, ticks, mk, box_layout, log)
            if tint is not None:
                color_violins(vparts, tint)
            if labels or any(empty):
                ax.set_xticks(all_ticks)
                ax.set_xticklabels(labels or [str(t) for t in all_ticks])
        else:  # strip (JMP_GAP J5 #3): points-only, no box/violin glyph
            ax.set_xticks(all_ticks)
            ax.set_xticklabels(cat_labels)
        if kind == "strip" or any(empty) or x_positions is not None or curved_boxes(box_layout):
            ax.set_xlim(0.5, 0.5 + span)
        # Review finding 10: `box_stats` is computed ONCE and shared by the outliers scatter, the
        # summary marker, the connect-means line and a new-style violin's inner glyph (a legacy
        # violin with no points or summary needs none of it).
        connect_box = (box_layout or {}).get("connect") if kind == "box" else None  # item 53
        connect_wanted = (
            kind in ("box", "strip") and show_connect_means and len(groups) > 1 and not connect_box
        )
        inner = kind == "violin" and mk.violin_quartiles
        need_stats = (
            mk.scatter == "outliers" or mk.summary != "none" or connect_wanted or inner
            or bool(connect_box)
        )
        box_stats_cache = (
            [_box_stats(g, rule=mk.box_rule) for g in groups] if need_stats and groups else None
        )
        if inner and box_stats_cache is not None:
            draw_violin_marks(ax, ticks, box_stats_cache, vparts, box_layout)
        looks = point_looks(kind, box_layout, mk.half_width)  # item 53: follow the box; strip: own
        scatter_points(
            ax, groups, filled_labels, ticks, row_indices, mk, box_stats_cache, tint, looks
        )
        # Box, strip AND violin (P2.6 box 1): a legacy violin resolves to no
        # summary, so its output is unchanged.
        overlay_summary(ax, groups, ticks, mk, box_stats_cache)
        draw_connect_lines(
            ax, connect_wanted, connect_box, (all_groups, all_ticks, cat_labels, filled),
            (groups, ticks, row_indices, box_stats_cache), connect_breaks, axis_style, mk.box_rule,
        )
        draw_comparisons(ax, comparisons, all_ticks)
        draw_page_marks(ax, span, page_marks)
        mark_empty_slots(ax, all_ticks, empty)
        if show_n:
            captions = [f"n={int(g.size)}" for g in all_groups]
            annotate_top_counts(
                ax, all_ticks, [g.size for g in all_groups], thinned_counts(ax, captions),
            )
        ax._qz_slot_ticks = all_ticks  # the group table's columns (figure_axis_table)
        return style_category_axis(
            ax, all_ticks, cat_labels, raw_labels=raw_labels or cat_labels, **(axis_style or {}),
        )

    if kind == "cdf":
        if not isinstance(data, list) or not data:
            raise ValueError("cdf needs a non-empty list of columns")
        cols = data if is_multi(data) else [data]  # one flat sample = one column
        draw_cdf(ax, cols, labels, cdf, fit, colors, rug, st.line_width)
        return None
    if kind == "histogram" and is_multi(data):  # several columns, shared bins (figure_hist_multi)
        draw_histogram_multi(
            ax, data, labels, bins, colors, opts=hist_opts, line_width=st.line_width  # type: ignore[arg-type]
        )
        draw_rug(ax, data, colors, rug)  # type: ignore[arg-type]
        return None
    broken = fit is None and (hist_opts or {}).get("breaks")
    if kind == "histogram" and (uses_options(hist_opts) or broken):
        # a lone histogram with a count-axis break or the opt-in bins / height / cumulative line:
        # the several-column drawing of one column (it draws the fit curve too)
        one_col = [np.asarray(data, dtype=float).ravel()]
        draw_histogram_multi(
            ax, one_col, labels, bins, colors, opts=hist_opts, fit=fit, line_width=st.line_width
        )
        draw_rug(ax, one_col, colors, rug)
        return None
    sample = np.asarray(data, dtype=float).ravel()
    # One glyph colour (``colors[0]``): the canvas' ``seriesColor(0)``, when
    # the client sent its palette; matplotlib's own otherwise, as before.
    one: str | None = colors[0] if colors else None
    if kind in ("qq", "probability"):
        glyph = one or (st.accent if hasattr(st, "accent") else None)
        draw_qq(ax, sample, dist, hist_opts, color=glyph, line_width=st.line_width)
        ax.set_xlabel(ax.get_xlabel() or f"Theoretical quantiles ({dist})")
        ax.set_ylabel(ax.get_ylabel() or "Sample quantiles")
        return None

    draw_histogram_one(ax, sample, bins, fit, one, st.line_width, hist_opts)
    draw_rug(ax, [sample], [one], rug)
    return None
