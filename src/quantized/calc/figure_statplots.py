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
from matplotlib.colors import to_rgba
from numpy.typing import ArrayLike

from quantized.calc.figure_category_axis import style_category_axis
from quantized.calc.figure_cdf import draw_cdf
from quantized.calc.figure_count_labels import thinned_counts
from quantized.calc.figure_dist2 import DIST2_KINDS, render_dist2_figure
from quantized.calc.figure_dist3 import DIST3_KINDS, render_dist3_figure
from quantized.calc.figure_fonts import font_family_rc
from quantized.calc.figure_group_notes import (
    add_caveat,
    annotate_top_counts,
    mark_empty_slots,
)
from quantized.calc.figure_hist_multi import draw_histogram_multi, is_multi
from quantized.calc.figure_label_step import hinted_label, label_hint
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_qq import QQ_KINDS, draw_qq, qq_options_apply
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_rug import draw_rug
from quantized.calc.figure_stat_colors import check_aligned, color_boxes, color_violins
from quantized.calc.figure_stat_comparisons import draw_comparisons
from quantized.calc.figure_stat_inset import draw_stat_inset
from quantized.calc.figure_stat_marks import (
    draw_violin_inner,
    overlay_summary,
    resolve_marks,
    scatter_points,
)
from quantized.calc.figure_statplots_means import draw_connect_means_line
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_text_fonts import style_figure
from quantized.calc.statplots import box_stats as _box_stats
from quantized.calc.statplots import histogram as _histogram
from quantized.calc.statplots_inset import inset_refusal

__all__ = ["STATPLOT_KINDS", "render_statplot_figure"]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
# "strip" (JMP_GAP J5 #3): a points-only categorical plot, same category
# slots as box/violin but no quartile/whisker glyph -- always scatters jittered
# points, optionally overlaid with a mean+-95% CI marker (#2).
STATPLOT_KINDS = ("box", "violin", "qq", "probability", "histogram", "strip", "cdf",
                  *DIST2_KINDS, *DIST3_KINDS)
_GROUPED = ("box", "violin", "strip")


def _clean_groups(groups: list[ArrayLike]) -> list[np.ndarray]:
    out = []
    for g in groups:
        v = np.asarray(g, dtype=float).ravel()
        v = v[np.isfinite(v)]
        if v.size == 0:
            raise ValueError("every group must have at least one finite value")
        out.append(v)
    return out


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
    is_qq = kind in QQ_KINDS
    if dist2 is not None and is_qq and not qq_options_apply(dist2):
        raise ValueError(f"these options do not apply to kind {kind!r}")
    if dist2 is not None and not is_qq and kind not in (*DIST2_KINDS, *DIST3_KINDS, "histogram"):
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
        # Rich-text labels (GOTO #5): de-math INVALID $...$ so savefig never
        # raises. Inside render_scope (review fix): every trial-parse below
        # reacquires the SAME re-entrant lock this scope already holds --
        # one real acquire per render, not one per label.
        title = safe_mathtext_label(title)
        x_label = safe_mathtext_label(x_label)
        y_label = safe_mathtext_label(y_label)
        # Review finding 8: the RAW labels ride alongside the sanitized ones
        # -- `_draw_statplot` needs sanitized text for its own direct ticklabel
        # uses (boxplot/violinplot/strip, and the "any empty" fallback), but
        # `style_category_axis`'s WRAP must measure the raw text (escaping
        # changes character counts) and is given `raw_labels` for that.
        raw_labels = [str(g) for g in labels] if labels else None
        labels = [safe_mathtext_label(str(g)) for g in labels] if labels else labels
        fig = new_figure(figsize=figsize)
        ax = fig.subplots()
        def draw_on(a: Any, *, magnifier: bool = False) -> Any:  # the plot, or its inset's repeat
            return _draw_statplot(
                a, kind, data, labels, dist, bins, fit, st,
                show_points=show_points, point_row_indices=point_row_indices,
                show_mean_ci=show_mean_ci, show_connect_means=show_connect_means,
                show_n=show_n and not magnifier, connect_breaks=connect_breaks, marks=marks,
                axis_style=axis_style, raw_labels=raw_labels, colors=colors,
                comparisons=None if magnifier else comparisons, cdf=cdf, rug=rug, hist_opts=dist2,
            )

        outer = draw_on(ax)
        if y_domain is not None:
            ax.set_ylim(float(y_domain[0]), float(y_domain[1]))
        if inset is not None:
            draw_stat_inset(ax, inset, lambda a: draw_on(a, magnifier=True))
        layout_rect = add_caveat(fig, caveat)
        if title:
            ax.set_title(title)
        if x_label or label_hint(ax):  # a thinned category axis says so in its title
            (outer or ax).set_xlabel(hinted_label(ax, x_label))
        if y_label:
            ax.set_ylabel(y_label)
        if not st.box_on:
            ax.spines["top"].set_visible(False)
            ax.spines["right"].set_visible(False)
        style_figure(fig, text_fonts)  # before the layout: a big title takes room from the plot
        fig.tight_layout(rect=layout_rect)  # None = the default layout
        return savefig_bytes(fig, fmt, dpi=resolved_dpi, svg_text_as_paths=svg_text_as_paths)


def _clean_groups_with_indices(
    data: list[ArrayLike], row_indices: list[list[int]] | None,
) -> tuple[list[np.ndarray], list[list[int]]]:
    """Like ``_clean_groups`` but keeps each surviving value's row index
    aligned (masks both by the SAME finite mask) -- ``show_points``'s jitter
    needs the ORIGINAL dataset row index, not a point's position after
    dropping non-finite values. A missing/length-mismatched ``row_indices``
    entry degrades to a plain ``0..n-1`` sequence for that group (never
    raises -- jitter identity with the screen is best-effort, not load-
    bearing for the plot to render).

    A group with no finite value is kept, EMPTY, at its position (P2.6 box
    2: its slot stays on the axis with an ``n=0`` marker); only a request in
    which EVERY group is empty is refused."""
    groups: list[np.ndarray] = []
    idxs: list[list[int]] = []
    for i, g in enumerate(data):
        v = np.asarray(g, dtype=float).ravel()
        mask = np.isfinite(v)
        groups.append(v[mask])
        raw_idx = row_indices[i] if row_indices is not None and i < len(row_indices) else None
        if raw_idx is not None and len(raw_idx) == v.size:
            idx_arr = np.asarray(raw_idx, dtype=int)[mask]
            idxs.append([int(x) for x in idx_arr])
        else:
            idxs.append(list(range(int(mask.sum()))))
    if not any(g.size for g in groups):
        raise ValueError("at least one group must have a finite value")
    return groups, idxs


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
        all_groups, all_idx = _clean_groups_with_indices(data, point_row_indices)
        check_aligned(colors, len(all_groups), "group")
        all_ticks = list(range(1, len(all_groups) + 1))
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
                "patch_artist": tint is not None,
            }
            if mk.box_width is not None:
                box_kw["widths"] = mk.box_width
            if any(empty):
                # boxplot sizes boxes from the spread of the positions it is
                # GIVEN (clip(0.15*ptp, 0.15, 0.5)); pass the width the full
                # axis would get, so where the empty slots fall cannot change
                # every box's width.
                box_kw.setdefault("widths", float(np.clip(0.15 * (len(all_ticks) - 1), 0.15, 0.5)))
                parts = ax.boxplot(groups, positions=ticks, **box_kw)
                ax.set_xticks(all_ticks)
                ax.set_xticklabels(labels or [str(t) for t in all_ticks])
            else:
                parts = ax.boxplot(groups, tick_labels=labels, **box_kw)
            if tint is not None:
                color_boxes(parts, tint)
        elif kind == "violin":
            # A new-style request draws the screen's glyph width (the points'
            # jitter is scaled to it); matplotlib's own default is 0.5. Its
            # inner glyph is the box's (q1-q3 bar + median dot, drawn below
            # once the stats exist); only a legacy request keeps matplotlib's
            # mean + extrema lines.
            vparts = ax.violinplot(
                groups, positions=ticks, widths=mk.box_width or 0.5,
                showmeans=not mk.violin_quartiles, showextrema=not mk.violin_quartiles,
            )
            if tint is not None:
                color_violins(vparts, tint)
            if labels or any(empty):
                ax.set_xticks(all_ticks)
                ax.set_xticklabels(labels or [str(t) for t in all_ticks])
        else:  # strip (JMP_GAP J5 #3): points-only, no box/violin glyph
            ax.set_xticks(all_ticks)
            ax.set_xticklabels(cat_labels)
        if kind == "strip" or any(empty):
            ax.set_xlim(0.5, len(all_groups) + 0.5)
        # Review finding 10: `box_stats` (quantiles/whiskers/mean/sem/CI) is
        # the SAME expensive-ish per-group computation all three of these
        # want -- computed ONCE here and shared, rather than once each,
        # whenever at least one of them actually needs it (an outliers
        # scatter reads the Tukey whiskers; a summary marker or the
        # connect-means line reads the mean; a new-style violin's inner
        # glyph reads the quartiles). A LEGACY violin with no points/summary
        # needs none of this, so it stays skipped entirely.
        connect_wanted = kind in ("box", "strip") and show_connect_means and len(groups) > 1
        inner = kind == "violin" and mk.violin_quartiles
        need_stats = mk.scatter == "outliers" or mk.summary != "none" or connect_wanted or inner
        box_stats_cache = [_box_stats(g) for g in groups] if need_stats and groups else None
        if inner and box_stats_cache is not None:
            draw_violin_inner(ax, ticks, box_stats_cache)
        scatter_points(ax, groups, filled_labels, ticks, row_indices, mk, box_stats_cache, tint)
        # Box, strip AND violin (P2.6 box 1): a legacy violin resolves to no
        # summary, so its output is unchanged.
        overlay_summary(ax, groups, ticks, mk, box_stats_cache)
        if connect_wanted:
            axis_tiers = (axis_style or {}).get("tiers")
            all_stats: list[dict[str, Any] | None] = [None] * len(all_groups)
            if box_stats_cache is not None:
                for i, gi in enumerate(filled):
                    all_stats[gi] = box_stats_cache[i]
            draw_connect_means_line(
                ax, all_groups, all_ticks, cat_labels, connect_breaks, axis_tiers, all_stats,
            )
        draw_comparisons(ax, comparisons, all_ticks)
        mark_empty_slots(ax, all_ticks, empty)
        if show_n:
            captions = [f"n={int(g.size)}" for g in all_groups]
            annotate_top_counts(
                ax, all_ticks, [g.size for g in all_groups], thinned_counts(ax, captions),
            )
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
        draw_histogram_multi(ax, data, labels, bins, colors, opts=hist_opts)  # type: ignore[arg-type]
        draw_rug(ax, data, colors, rug)  # type: ignore[arg-type]
        return None
    if kind == "histogram" and fit is None and (hist_opts or {}).get("breaks"):
        # a lone histogram with a count-axis break: the several-column drawing of one column
        one_col = [np.asarray(data, dtype=float).ravel()]
        draw_histogram_multi(ax, one_col, labels, bins, colors, opts=hist_opts)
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

    # histogram
    h = _histogram(sample, bins=bins, density=fit is not None, fit=fit)
    edges = np.asarray(h["edges"])
    # The canvas: each bin filled at alpha 0.45, edged opaque, in that colour.
    hist_colors: dict[str, Any] = (
        {"color": to_rgba(one, 0.45), "edgecolor": one} if one
        else {"color": "0.6", "edgecolor": "white"}
    )
    ax.hist(sample, bins=edges, density=fit is not None, linewidth=0.5, **hist_colors)
    if fit is not None and "fit" in h:
        ax.plot(h["fit"]["x"], h["fit"]["pdf"], color="0.1", linewidth=st.line_width)
    draw_rug(ax, [sample], [one], rug)
    return None
