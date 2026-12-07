"""Smith-chart publication figure: the reflection coefficient of two columns on the unit disk.

The export twin of the Stage's Smith canvas (``frontend/src/components/Stage/smithDraw.ts``,
geometry in ``lib/smithOptions.ts`` / ``lib/smithModel.ts``). Nothing that could be derived two
ways is derived here: the wire (``routes.export_figures_smith.SmithSpec``) carries Gamma of every
point (``None`` = nothing drawn: a missing cell, or a point outside the unit circle, which is never
drawn at a wrong place), the grid's circles and arcs (centre, radius, angles) and labels, the
caption that says what the two columns were read as, the legend text and the note. This module only
draws them, in Gamma coordinates (x right, y up) on equal axes: the rim, the grid in the other
plots' grid look (the rim a little stronger), the labels, and the trace, broken at every ``None``.

Pure layer: data in, bytes out; no fastapi/pydantic.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

import matplotlib as mpl
import numpy as np
from matplotlib.patches import Arc, Circle

from quantized.calc.figure import _plot_kwargs, style_rc
from quantized.calc.figure_greyscale import apply_greyscale
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_marks import warn_marks_not_drawn
from quantized.calc.figure_narrow import Fit, fit_narrow, overlapping
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_ring_fit import paper_halo
from quantized.calc.figure_side_legend import footer, side_legend_layout
from quantized.calc.figure_styles import figure_style

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
WEB_GID = "smith-web"  # tags the grid circles, arcs and the axis line
TRACE_GID = "smith-trace"  # tags the drawn trace
OUTSIDE = 1 + 1e-9


def runs(gamma: Sequence[tuple[float, float] | None]) -> list[list[tuple[float, float]]]:
    """Runs of drawn points: a ``None`` ends a run (the line never crosses an undrawn point)."""
    out: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] = []
    for g in gamma:
        if g is None:
            if cur:
                out.append(cur)
            cur = []
        else:
            cur.append(g)
    if cur:
        out.append(cur)
    return out


def render_smith_figure(
    gamma: Sequence[tuple[float, float] | None],
    *,
    circles: Sequence[Mapping[str, float]],
    arcs: Sequence[Mapping[str, float]],
    labels: Sequence[Mapping[str, Any]],
    point_labels: Sequence[Mapping[str, Any]] = (),
    name: str = "",
    caption: str = "",
    note: str | None = None,
    grid: bool = True,
    title: str = "",
    fmt: str = "pdf",
    style: str = "default",
    series_styles: Sequence[Mapping[str, Any] | None] | None = None,
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    transparent: bool = False,
    greyscale: bool = False,
    svg_text_as_paths: bool = False,
) -> bytes:
    """Render the Smith chart and return the image bytes."""
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    if any(g is not None and np.hypot(*g) > OUTSIDE for g in gamma):
        raise ValueError("a point outside the unit circle is never drawn")
    warn_marks_not_drawn(series_styles, "Smith figures")
    if greyscale:
        series_styles = apply_greyscale(series_styles, 1)
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    spec = series_styles[0] if series_styles else None
    base_pt = float(mpl.rcParams["font.size"])

    def draw(size: tuple[float, float], fit: Fit) -> tuple[Any, float, bool]:
        """The whole figure at ``size`` with the texts sized as ``fit`` says."""
        fig = new_figure(figsize=size)
        texts: list[Any] = []
        ax = fig.subplots()
        ax.set_aspect("equal")
        # a little margin: the rim's own width must not be cut flat by the axes box at +-1
        ax.set_xlim(-1.03, 1.03)
        ax.set_ylim(-1.03, 1.03)
        ax.axis("off")
        # The grid is the other plots' grid: matplotlib's colour, width and the style's alpha.
        web = mpl.rcParams["grid.color"]
        lw = float(mpl.rcParams["grid.linewidth"])
        alpha = st.grid_alpha if st.grid_alpha > 0 else 0.25
        if grid:
            for c in circles:
                p = Circle(
                    (c["cx"], c["cy"]), c["r"], fill=False, ec=web, lw=lw, alpha=alpha, gid=WEB_GID
                )
                ax.add_patch(p)
            for a in arcs:
                p2 = Arc(
                    (a["cx"], a["cy"]),
                    2 * a["r"],
                    2 * a["r"],
                    theta1=a["a0"],
                    theta2=a["a1"],
                    ec=web,
                    lw=lw,
                    alpha=alpha,
                    gid=WEB_GID,
                )
                ax.add_patch(p2)
            ax.plot([-1.0, 1.0], [0.0, 0.0], color=web, lw=lw, alpha=alpha, gid=WEB_GID)
        ax.add_patch(
            Circle(
                (0, 0), 1.0, fill=False, ec=web, lw=lw * 1.6, alpha=min(1.0, alpha * 2), gid=WEB_GID
            )
        )
        on_axis = 0  # the numbers on the real axis; thinned to every second one (0.2, 1, 5)
        for lab in labels:
            if lab["va"] == "top" and lab["dy"] < 0:
                on_axis += 1
                if fit.thin and on_axis % 2 == 0:
                    continue
            texts.append(
                ax.annotate(
                    safe_mathtext_label(str(lab["text"])),
                    xy=(lab["x"], lab["y"]),
                    xytext=(lab["dx"], lab["dy"]),
                    textcoords="offset points",
                    ha=lab["ha"],
                    va=lab["va"],
                    annotation_clip=False,
                    fontsize=fit.pt(max(6.0, st.legend_font_size - 2)),
                    color="0.35",
                    path_effects=paper_halo(fig),
                )
            )
        kw = _plot_kwargs(st.line_width, st.marker_size, spec)
        first = True
        for run in runs(gamma):
            xs, ys = zip(*run, strict=True)
            if (
                len(run) == 1 and "marker" not in kw
            ):  # a lone point is not lost (the canvas draws a dot)
                one = {k: v for k, v in kw.items() if k == "color"}
                ax.plot(
                    xs,
                    ys,
                    linestyle="none",
                    marker="o",
                    markersize=3,
                    gid=TRACE_GID,
                    zorder=3,
                    **one,
                )
                continue
            ax.plot(
                xs,
                ys,
                zorder=3,
                gid=TRACE_GID,
                label=safe_mathtext_label(name) if first and name else None,
                **kw,
            )
            first = False
        for q, pl in enumerate(point_labels):
            if fit.thin and q % 2:  # every second point label
                continue
            texts.append(
                ax.annotate(
                    safe_mathtext_label(str(pl["text"])),
                    xy=(pl["x"], pl["y"]),
                    xytext=(4, 4),
                    textcoords="offset points",
                    ha="left",
                    va="bottom",
                    fontsize=fit.pt(max(6.0, st.legend_font_size - 2)),
                )
            )
        if title:
            # room for the rim label above the chart (+j1: its 5 pt stand-off and its own height)
            label_pt = fit.pt(max(6.0, st.legend_font_size - 2))
            texts.append(
                ax.set_title(
                    safe_mathtext_label(title),
                    pad=10.0 + 5.0 + 1.4 * label_pt,
                    fontsize=fit.size(base_pt * 1.2),
                )
            )
        foot = footer(
            fig,
            [safe_mathtext_label(t) for t in (caption, note) if t],
            fontsize=fit.pt(max(6.0, st.legend_font_size - 1)),
        )
        side_legend_layout(
            fig,
            ax,
            frameon=st.legend_box,
            fontsize=fit.pt(st.legend_font_size),
            bottom=foot,
            max_chars=fit.legend_chars,
            max_h=fit.legend_max_h,
        )
        fig.canvas.draw()
        left = ax.transData.transform((-1.0, 0.0))
        right = ax.transData.transform((1.0, 0.0))
        diameter = float(np.hypot(*(right - left))) / float(fig.bbox.width)
        return fig, diameter, overlapping(fig, texts)

    with render_scope(style_rc(st, {})):
        fig = fit_narrow(
            draw,
            width_in=width_in or st.fig_width_in,
            height_in=height_in,
            default_height_in=st.fig_height_in,
        )
        return savefig_bytes(
            fig, fmt, dpi=resolved_dpi, transparent=transparent, svg_text_as_paths=svg_text_as_paths
        )
