"""Export side of the marginal and ridgeline plots (``Stage/statRenderDist2.ts``).

Both draw exactly the vertices of ``calc.statplots_marginal.marginal_geometry``
and ``calc.statplots_ridgeline.ridgeline_geometry``; the canvas maps the same
vertices to pixels, and ``tests/fixtures/wire/stat_marginal.json`` /
``stat_ridgeline.json`` pin the two together. Artists carry gids
(``marginal-points``, ``marginal-x-bars``, ``marginal-y-box``, ``ridge-fill-<k>``
...) so tests and audits can find them.

The marginal figure is a 3 x 3 grid whose rows are ``[R, G, 1-R-G]`` and columns
``[1-R-G, G, R]`` (``R`` = ``MARGINAL_RATIO``, ``G`` = ``MARGINAL_GAP``), the
centre row and column left empty: the scatter, the top strip and the right
strip take the same fractions of the plot area the canvas gives them.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from numpy.typing import ArrayLike

from quantized.calc.figure_dist2_key import draw_corner_key
from quantized.calc.figure_fonts import font_family_rc
from quantized.calc.figure_group_notes import add_caveat
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_text_fonts import style_figure
from quantized.calc.statplots_binwidth import below_start_note
from quantized.calc.statplots_marginal import (
    BOX_BAND,
    MARGINAL_GAP,
    MARGINAL_RATIO,
    marginal_geometry,
    marginal_series,
)
from quantized.calc.statplots_ridge_style import RIDGE_OUTLINE_COLOR, ridge_alpha, ridge_legend_rows
from quantized.calc.statplots_ridgeline import (
    RIDGE_CUT,
    RIDGE_POINTS,
    ridgeline_geometry,
    ridgeline_series,
)
from quantized.heavy_import import heavy_imports

__all__ = ["DIST2_KINDS", "draw_marginal", "draw_ridgeline", "render_dist2_figure", "ridge_look"]

DIST2_KINDS = ("marginal", "ridgeline")
POINT_ALPHA = 0.85  # the canvas's twin (statRenderMarginal.ts), pinned by wire/stat_marginal.json
STRIP_ALPHA = 0.55


def _color(colors: Sequence[str | None] | None, k: int) -> str:
    c = colors[k] if colors and k < len(colors) else None
    return c or f"C{k}"


def _quad(axis: str, a0: float, a1: float, c0: float, c1: float) -> list[tuple[float, float]]:
    """A rectangle spanning ``a0..a1`` ALONG the strip's axis and ``c0..c1``
    across it; the right strip (``axis == "y"``) is the top strip transposed."""
    pts = [(a0, c0), (a1, c0), (a1, c1), (a0, c1)]
    return pts if axis == "x" else [(c, a) for a, c in pts]


def _pair(axis: str, a: float, c: float) -> tuple[float, float]:
    return (a, c) if axis == "x" else (c, a)


def _draw_strip(ax: Any, axis: str, strip: dict[str, Any], color: str, tag: str = "") -> None:
    with heavy_imports("matplotlib.collections"):
        from matplotlib.collections import LineCollection, PolyCollection

    gid = f"marginal-{axis}{tag}"
    kind = strip["kind"]
    if kind == "histogram":
        polys = [_quad(axis, x0, x1, 0.0, h) for x0, x1, h in strip["bars"]]
        ax.add_collection(
            PolyCollection(polys, facecolors=[color], alpha=STRIP_ALPHA, linewidths=0,
                           gid=f"{gid}-bars"),
            autolim=False,
        )
    elif kind in ("density", "violin"):
        if strip["polygon"]:
            poly = [_pair(axis, a, c) for a, c in strip["polygon"]]
            ax.add_collection(
                PolyCollection([poly], facecolors=[color], alpha=STRIP_ALPHA, edgecolors=[color],
                               linewidths=1.0, gid=f"{gid}-{kind}"),
                autolim=False,
            )
    elif kind == "box":
        q1, q3 = strip["box"]
        lo, hi = strip.get("band", BOX_BAND)
        mid = 0.5 * (lo + hi)
        ax.add_collection(
            PolyCollection([_quad(axis, q1, q3, lo, hi)], facecolors=[color], alpha=STRIP_ALPHA,
                           edgecolors=[color], gid=f"{gid}-box"),
            autolim=False,
        )
        med = strip["median"]
        ax.add_collection(
            LineCollection([[_pair(axis, med, lo), _pair(axis, med, hi)]], colors=[color],
                           linewidths=1.5, gid=f"{gid}-median"),
            autolim=False,
        )
        wlo, whi = strip["whiskers"]
        ax.add_collection(
            LineCollection(
                [[_pair(axis, wlo, mid), _pair(axis, q1, mid)],
                 [_pair(axis, q3, mid), _pair(axis, whi, mid)]],
                colors=[color], linewidths=1.0, gid=f"{gid}-whiskers"),
            autolim=False,
        )
        fl = strip["fliers"]
        if fl:
            pts = [_pair(axis, v, mid) for v in fl]
            ax.scatter([p[0] for p in pts], [p[1] for p in pts], s=8, facecolors="none",
                       edgecolors=color, linewidths=0.8, gid=f"{gid}-fliers")
    else:
        segs = [[_pair(axis, x, y0), _pair(axis, x, y1)] for x, y0, y1 in strip["ticks"]]
        ax.add_collection(
            LineCollection(segs, colors=[color], alpha=STRIP_ALPHA, linewidths=1.0,
                           gid=f"{gid}-rug"),
            autolim=False,
        )


def draw_marginal(
    fig: Any,
    x: ArrayLike,
    y: ArrayLike,
    *,
    kind: str = "histogram",
    bins: str | int = "fd",
    color: str = "C0",
    x_label: str = "",
    y_label: str = "",
    title: str = "",
    group: ArrayLike | None = None,
    group_labels: Sequence[str] | None = None,
    group_colors: Sequence[str | None] | None = None,
    color_by: ArrayLike | None = None,
    color_label: str = "",
    size_by: ArrayLike | None = None,
    size_label: str = "",
    color_levels: Sequence[str] | None = None,
    size_levels: Sequence[str] | None = None,
    parent: Any = None,
    bin_x: Mapping[str, Any] | None = None,
    bin_y: Mapping[str, Any] | None = None,
    box_rule: Mapping[str, Any] | None = None,
    notes: list[str] | None = None,
    below: dict[str, int] | None = None,
    kind_right: str | None = None,
) -> dict[str, Any]:
    """Draw the scatter and both marginal strips on ``fig`` (or inside the grid cell ``parent``, a
    ``SubplotSpec``, when the marginal is one panel of a facet grid); returns the axes as
    ``{"main", "x", "y"}`` (``x`` = the top strip, ``y`` = the right) plus ``"key"``
    (the corner cell) when an encoding is on. ``group`` / ``color_by`` / ``size_by`` are
    the opt-in encodings of ``calc.statplots_marginal``; group ``g`` is colour
    ``group_colors[g]``. ``color_levels`` / ``size_levels`` make ``color_by`` / ``size_by`` level
    ids of a text-coded column: level ``i`` is ``group_colors[i]`` (colour) and its own marker
    size. ``notes`` (out) receives the figure's footnote, if it has one: the values below an
    explicit bin start that the strip leaves out (``statplots_binwidth.below_start_note``).
    ``below`` (out) receives the same counts per strip, ``{"x": n, "y": m}``, for a faceted
    grid's one note (``below_start_facets_note``). ``kind_right`` (opt-in) is the right strip's own
    kind when it differs from the top strip's ``kind``."""
    series = marginal_series(
        x, y, kind=kind, bins=bins, group=group, group_labels=group_labels, color=color_by,
        color_label=color_label, size=size_by, size_label=size_label,
        color_levels=color_levels, size_levels=size_levels, bin_x=bin_x, bin_y=bin_y,
        box_rule=box_rule, kind_right=kind_right,
    )
    note = below_start_note(series["marginals"])
    if below is not None:
        below.update({a: int(series["marginals"][a].get("below_start") or 0) for a in ("x", "y")})
    if note and notes is not None:
        notes.append(note)
    geo = marginal_geometry(series)
    r, g = MARGINAL_RATIO, MARGINAL_GAP
    grid: dict[str, Any] = {
        "width_ratios": [1 - r - g, g, r], "height_ratios": [r, g, 1 - r - g],
        "wspace": 0.0, "hspace": 0.0,
    }
    gs = fig.add_gridspec(3, 3, **grid) if parent is None else parent.subgridspec(3, 3, **grid)
    main = fig.add_subplot(gs[2, 0])
    top = fig.add_subplot(gs[0, 0], sharex=main)
    right = fig.add_subplot(gs[2, 2], sharey=main)
    top._qz_strip = right._qz_strip = True  # the page's axis settings are the main axes' only
    pts = geo["points"]
    paint: Any = color
    if "fills" in geo:
        paint = geo["fills"]
    elif "point_group" in geo:
        paint = [_color(group_colors, g) for g in geo["point_group"]]
    elif "point_color" in geo:
        paint = [_color(group_colors, g) for g in geo["point_color"]]
    sizes: Any = [d * d for d in geo["diameters"]] if "diameters" in geo else 9
    main.scatter([p[0] for p in pts], [p[1] for p in pts], s=sizes, color=paint,
                 alpha=POINT_ALPHA, linewidths=0, gid="marginal-points")
    main.set_xlim(*geo["domain"]["x"])
    main.set_ylim(*geo["domain"]["y"])
    if "group_strips" in geo:
        for axis, strip_ax in (("x", top), ("y", right)):
            for g, strip in enumerate(geo["group_strips"][axis]):
                if strip:
                    _draw_strip(strip_ax, axis, strip, _color(group_colors, g), f"-g{g}")
    else:
        _draw_strip(top, "x", geo["strips"]["x"], color)
        _draw_strip(right, "y", geo["strips"]["y"], color)
    top.set_ylim(0.0, 1.0)
    right.set_xlim(0.0, 1.0)
    top.set_yticks([])
    right.set_xticks([])
    top.tick_params(labelbottom=False, bottom=False)
    right.tick_params(labelleft=False, left=False)
    if x_label:
        main.set_xlabel(x_label)
    if y_label:
        main.set_ylabel(y_label)
    if title:
        top.set_title(title)
    axes = {"main": main, "x": top, "y": right}
    if "key" in geo:
        axes["key"] = fig.add_subplot(gs[0, 2])
        draw_corner_key(
            axes["key"], geo["key"], [_color(group_colors, g) for g in range(64)],
            marker_color=color,
        )
    return axes


def ridge_look(opts: dict[str, Any]) -> dict[str, Any]:
    """The opt-in look and window keys of a ridgeline's options dict, as ``draw_ridgeline`` keywords
    (only those set, so an absent key is the default). Shared by the flat and the faceted export."""
    out: dict[str, Any] = {}
    for key in ("cut", "x_min", "x_max", "alpha"):
        if opts.get(key) is not None:
            out[key] = float(opts[key])
    if opts.get("outline"):
        out["outline"] = True
    return out


def draw_ridgeline(
    ax: Any,
    data: Sequence[Any],
    labels: Sequence[str] | None,
    *,
    overlap: float = 1.0,
    bw: str | float = "scott",
    n_points: int = RIDGE_POINTS,
    colors: Sequence[str | None] | None = None,
    line_width: float = 1.0,
    each: bool = False,
    d_max: float | None = None,
    legend: bool = False,
    cut: float = RIDGE_CUT,
    x_min: float | None = None,
    x_max: float | None = None,
    alpha: float | None = None,
    outline: bool = False,
) -> None:
    """Draw one filled density ridge per group, first group on top. ``legend`` (opt-in) adds a
    legend naming every ridge in its colour (``calc.statplots_ridge_style.ridge_legend_rows``).
    The opt-in look: ``cut`` (bandwidths a density extends past its data), ``x_min`` / ``x_max``
    (the value window), ``alpha`` (fill opacity) and ``outline`` (the open path base, curve, base
    stroked over the fill). Every default is today's figure."""
    fill_alpha = ridge_alpha(alpha)
    series = ridgeline_series([list(c) for c in data], bw=bw, n_points=n_points, cut=cut)
    geo = ridgeline_geometry(series, overlap, each, d_max, x_min=x_min, x_max=x_max)
    for k, ridge in enumerate(geo["ridges"]):
        c = _color(colors, k)
        ax.fill(*zip(*ridge["fill"], strict=True), facecolor=c, alpha=fill_alpha, linewidth=0,
                zorder=2 + 0.01 * (2 * k), gid=f"ridge-fill-{k}")
        ax.plot(*zip(*ridge["line"], strict=True), color=c, linewidth=line_width,
                zorder=2 + 0.01 * (2 * k + 1), gid=f"ridge-line-{k}")
        if outline:
            # base, curve, base: the curve and the two vertical ends, no line along the baseline
            ax.plot(*zip(*ridge["fill"], strict=True),
                    color=RIDGE_OUTLINE_COLOR, linewidth=line_width,
                    zorder=2 + 0.01 * (2 * k + 1) + 0.005, gid=f"ridge-outline-{k}")
    ax.set_xlim(*geo["domain"])
    ax.set_ylim(*geo["y_domain"])
    ax.set_yticks(geo["baselines"])
    ax.set_yticklabels(
        [safe_mathtext_label(str(labels[k])) if labels and k < len(labels) else f"group {k + 1}"
         for k in range(len(geo["ridges"]))]
    )
    if legend:
        with heavy_imports("matplotlib.patches"):
            from matplotlib.patches import Patch
        rows = ridge_legend_rows(
            labels, [_color(colors, k) for k in range(len(geo["ridges"]))], len(geo["ridges"])
        )
        leg = ax.legend(
            handles=[Patch(facecolor=c, alpha=fill_alpha, linewidth=0) for _, c in rows],
            labels=[safe_mathtext_label(n) for n, _ in rows], loc="upper right", frameon=False,
        )
        leg.set_gid("ridge-legend")


def render_dist2_figure(
    kind: str,
    data: Any,
    labels: Sequence[str] | None,
    options: dict[str, Any] | None,
    *,
    fmt: str,
    style: str,
    bins: str | int,
    title: str,
    x_label: str,
    y_label: str,
    dpi: int | None,
    width_in: float | None,
    height_in: float | None,
    colors: Sequence[str | None] | None,
    svg_text_as_paths: bool,
    text_fonts: Mapping[str, Any] | None = None,  # legend / plot-title font (figure_text_fonts)
) -> bytes:
    """Render a marginal (``data`` = ``[xs, ys]``) or ridgeline (``data`` = one
    list per group) figure to image bytes."""
    opts = options or {}
    st = figure_style(style)
    rc: dict[str, Any] = {
        **font_family_rc(st), "font.size": st.font_size, "axes.labelsize": st.font_size,
        "axes.titlesize": st.title_font_size,
    }
    with render_scope(rc):
        fig = new_figure(figsize=(width_in or st.fig_width_in, height_in or st.fig_height_in))
        title, x_label, y_label = (safe_mathtext_label(t) for t in (title, x_label, y_label))
        layout_rect = None
        if kind == "marginal":
            notes: list[str] = []
            if len(data) != 2:
                raise ValueError("a marginal plot needs two columns: x and y")
            axes = draw_marginal(
                fig, data[0], data[1], kind=str(opts.get("kind", "histogram")), bins=bins,
                color=_color(colors, 0), x_label=x_label, y_label=y_label, title=title,
                group=opts.get("group"), group_labels=opts.get("group_labels"),
                group_colors=colors, color_by=opts.get("color"),
                color_label=str(opts.get("color_label") or ""), size_by=opts.get("size"),
                size_label=str(opts.get("size_label") or ""),
                color_levels=opts.get("color_levels"), size_levels=opts.get("size_levels"),
                bin_x=opts.get("bin_x"), bin_y=opts.get("bin_y"),
                box_rule=opts.get("box_rule"), notes=notes,
                kind_right=opts.get("kind_right"),
            )
            layout_rect = add_caveat(fig, "\n".join(notes))  # a partial histogram says so
            if not st.box_on:
                for a in axes.values():
                    a.spines["top"].set_visible(False)
                    a.spines["right"].set_visible(False)
        else:
            ax = fig.subplots()
            draw_ridgeline(
                ax, data, labels, overlap=float(opts.get("overlap", 1.0)),
                bw=opts.get("bw", "scott"), colors=colors, line_width=st.line_width,
                each=bool(opts.get("each", False)), legend=bool(opts.get("legend", False)),
                **ridge_look(opts),
            )
            if title:
                ax.set_title(title)
            if x_label:
                ax.set_xlabel(x_label)
            if y_label:
                ax.set_ylabel(y_label)
            if not st.box_on:
                ax.spines["top"].set_visible(False)
                ax.spines["right"].set_visible(False)
        style_figure(fig, text_fonts)  # every axes' title and legend, the corner key's too
        fig.tight_layout(rect=layout_rect)
        return savefig_bytes(
            fig, fmt, dpi=int(dpi) if dpi is not None else int(st.dpi),
            svg_text_as_paths=svg_text_as_paths,
        )
