"""Publication rendering for pie and (multi-ring) doughnut charts.

Pure layer: wedge values (one ring per row of ``rings``), the category
labels and the hole size -> image bytes. The pie workshop previews exactly
this render (PNG at screen dpi) and exports the same request, so the screen
and the file never disagree.

Geometry (Origin's, ``io/origin_project/opju_pie.py``): the first wedge
starts at 12 o'clock and the wedges run clockwise; with ``hole`` > 0 the
rings share the annulus from ``hole`` to the outer radius equally, the first
ring innermost. Each ring is split by its own values' shares. A one-ring
chart prints each wedge's share in percent; the labels go to the legend.
Colours: ``colors`` (the theme's series colours, sent by the client) per
category, cycling; else matplotlib's cycle.

Options (``figure_pie_options.PieOptions``): start angle, direction, labels
(none, on the slice, beside it with a line; name / value / percent), the
smallest labelled share, legend, size, a pulled-out slice and a slice's own
border. The defaults draw what the pie drew before they existed. The map
variant (``render_pie_figure_map``) also returns every wedge's place in the
PNG, from the same draw, so a click on the preview finds its slice.
"""

from __future__ import annotations

import struct
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.figure_fonts import font_family_rc
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_legend_outside import fit_outside_legend, keep_on_page
from quantized.calc.figure_pie_labels import clear_labels, room_for_labels
from quantized.calc.figure_pie_options import PieOptions, check_pie_options
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_styles import figure_style

__all__ = [
    "MAX_PIE_WEDGES",
    "PieOptions",
    "pie_rings",
    "render_pie_figure",
    "render_pie_figure_map",
]

_FORMATS = ("pdf", "svg", "eps", "png", "tiff")
_FIGURE_SIZE_IN = (7, 5.5)
# Render cost is linear in wedges (~5 ms each at screen dpi; 5,000 took 23 s),
# and the workshop previews on every pick change while holding the render
# lock: a 10k-row value column must be refused, not rendered for a minute.
MAX_PIE_WEDGES = 2000


def pie_rings(hole: float, count: int) -> list[tuple[float, float]]:
    """``(inner, outer)`` radius of each ring, first ring innermost, the
    outer radius 1: equal rings from ``hole`` to 1 (one full disc for a pie)."""
    if count < 1:
        raise ValueError("a pie needs at least one ring")
    if not 0.0 <= hole < 1.0:
        raise ValueError("hole must be in [0, 1)")
    width = (1.0 - hole) / count
    return [(hole + k * width, hole + (k + 1) * width) for k in range(count)]


def _text(opts: PieOptions, name: str, value: float, pct: float) -> str:
    """One wedge's label: the ticked parts, name then value then percent."""
    out: list[str] = []
    if "name" in opts.label_parts:
        out.append(name)
    if "value" in opts.label_parts:
        digits = opts.value_decimals
        out.append(f"{value:g}" if digits is None else f"{value:.{digits}f}")
    if "percent" in opts.label_parts:
        out.append(f"{pct:.{opts.percent_decimals}f}%")
    return "\n".join(out) if len(out) > 1 else (out[0] if out else "")


def _on_slice(row: np.ndarray, names: list[str], opts: PieOptions) -> Any:
    """The ``autopct`` of one ring (matplotlib asks once per wedge, in order)."""
    order = iter(range(len(row)))

    def fn(pct: float) -> str:
        i = next(order)
        if pct / 100 < opts.min_percent / 100:  # a sliver prints nothing
            return ""
        return _text(opts, names[i], float(row[i]), pct)

    return fn


def _beside(
    ax: Any, wedges: list[Any], row: np.ndarray, names: list[str], opts: PieOptions
) -> list[tuple[Any, float]]:
    """The outer ring's labels outside the pie, each on a line from its wedge, and its share."""
    total = float(row.sum())
    out: list[tuple[Any, float]] = []
    for w, name, v in zip(wedges, names, row, strict=True):
        pct = 100.0 * float(v) / total
        if pct / 100 < opts.min_percent / 100:
            continue
        ang = np.deg2rad((w.theta1 + w.theta2) / 2)
        cx, cy = w.center
        c, s = float(np.cos(ang)), float(np.sin(ang))
        text = _text(opts, name, float(v), pct).replace("\n", ", ")
        label = ax.annotate(
            text,
            xy=(cx + w.r * c, cy + w.r * s),
            xytext=(cx + (w.r + 0.22) * c * 1.0, cy + (w.r + 0.22) * s),
            ha="left" if c >= 0 else "right",
            va="center",
            arrowprops={
                "arrowstyle": "-", "color": "0.35", "linewidth": 0.8, "shrinkA": 0, "shrinkB": 0,
            },
        )
        out.append((label, pct / 100))
    return out


def _geometry(fig: Any, ax: Any, drawn: list[list[Any]], width_px: int) -> list[dict[str, float]]:
    """Every wedge's ``ring``, ``index``, centre ``cx, cy`` and radii ``r0, r1``
    in pixels of the saved PNG (y down), and its angles ``a0 < a1`` in degrees
    counter-clockwise from 3 o'clock as drawn (``Wedge.theta1`` / ``theta2``)."""
    fig.canvas.draw()
    scale = width_px / float(fig.bbox.width)
    height = float(fig.bbox.height) * scale
    out: list[dict[str, float]] = []
    for k, ring in enumerate(drawn):
        for i, w in enumerate(ring):
            cx, cy = w.center
            x0, y0 = ax.transData.transform((cx, cy))
            x1, _ = ax.transData.transform((cx + w.r, cy))
            r1 = float(x1 - x0) * scale
            out.append({
                "ring": k, "index": i, "cx": float(x0) * scale, "cy": height - float(y0) * scale,
                "r0": r1 - float(w.width) * r1 / float(w.r) if w.width else 0.0, "r1": r1,
                "a0": float(w.theta1), "a1": float(w.theta2),
            })
    return out


def _render(
    rings: ArrayLike, labels: list[str], hole: float, colors: list[str] | None,
    fmt: str, style: str, dpi: int | None, title: str, options: PieOptions | None,
    want_map: bool,
) -> tuple[bytes, list[dict[str, float]]]:
    opts = options or PieOptions()
    if fmt not in _FORMATS:
        raise ValueError(f"fmt must be one of {_FORMATS}")
    vals = np.asarray(rings, dtype=float)
    if vals.ndim != 2 or vals.shape[1] == 0:
        raise ValueError("rings must be a 2-D (rings x categories) array")
    if vals.size > MAX_PIE_WEDGES:
        raise ValueError(
            f"a pie draws at most {MAX_PIE_WEDGES} wedges (rings x categories); got {vals.size}"
        )
    if len(labels) != vals.shape[1]:
        raise ValueError("one label per category is required")
    if not np.all(np.isfinite(vals)) or np.any(vals < 0) or np.any(vals.sum(axis=1) <= 0):
        raise ValueError("every value must be finite and >= 0, every ring's total > 0")
    if vals.shape[0] > 1 and hole <= 0:
        raise ValueError("several rings need a hole (a doughnut)")
    check_pie_options(opts, vals.shape[1])
    radii = pie_rings(hole, vals.shape[0])
    st = figure_style(style)
    resolved_dpi = int(dpi) if dpi is not None else int(st.dpi)
    rc: dict[str, Any] = {
        **font_family_rc(st),
        "font.size": st.font_size,
        "axes.titlesize": st.title_font_size,
    }
    palette = list(colors) if colors else None
    cats = vals.shape[1]
    wedge_colors = [palette[i % len(palette)] for i in range(cats)] if palette else None
    place = opts.label_place
    if place == "auto":
        place = "slice" if vals.shape[0] == 1 else "off"
    with render_scope(rc):
        title = safe_mathtext_label(title)
        names = [safe_mathtext_label(str(s)) for s in labels]
        fig = new_figure(figsize=_FIGURE_SIZE_IN)
        ax = fig.subplots()
        handles: list[Any] = []
        drawn: list[list[Any]] = []
        on_slice: list[tuple[Any, float]] = []
        beside: list[tuple[Any, float]] = []
        leg = None
        for row, (inner, outer) in zip(vals, radii, strict=True):
            wedges, *texts = ax.pie(
                row,
                radius=outer * opts.size,
                startangle=opts.start_angle,
                counterclock=not opts.clockwise,
                colors=wedge_colors,
                # matplotlib shifts a wedge by ``explode`` in data units, whatever its radius
                explode=[p * opts.size for p in opts.pull] if opts.pull else None,
                wedgeprops={
                    "width": (outer - inner) * opts.size, "edgecolor": "white", "linewidth": 0.8,
                },
                autopct=_on_slice(row, names, opts) if place == "slice" else None,
                pctdistance=(inner + outer) / 2 / outer if inner > 0 else 0.6,
            )
            for i, w in enumerate(wedges):
                if opts.edge_colors and opts.edge_colors[i]:
                    w.set_edgecolor(opts.edge_colors[i])
                if opts.edge_widths and opts.edge_widths[i] is not None:
                    w.set_linewidth(opts.edge_widths[i])
            drawn.append(list(wedges))
            if len(texts) > 1:
                total = float(row.sum())
                on_slice += zip(texts[1], (float(v) / total for v in row), strict=True)
            if not handles:
                handles = list(wedges)
        if place == "beside":
            beside = _beside(ax, drawn[-1], vals[-1], names, opts)
        if opts.pull and max(opts.pull) > 0:  # room for the slice that leaves the pie
            lim = 1.25 * max(1.0, (1.0 + max(opts.pull)) * opts.size)
            ax.set(xlim=(-lim, lim), ylim=(-lim, lim))
        ax.set_aspect("equal")
        if opts.legend:
            leg = ax.legend(
                handles, names, loc="center left", bbox_to_anchor=(1.0, 0.5), frameon=False
            )
            fit_outside_legend(fig, leg)
        if title:
            ax.set_title(title, fontsize=st.title_font_size)
        fig.tight_layout()
        named = "name" in opts.label_parts and len(beside) == cats
        roomy = bool(beside) and room_for_labels(fig, ax, [t for t, _ in beside], leg, named=named)
        if leg is not None and not roomy:
            keep_on_page(fig, leg)
        clear_labels(fig, beside or on_slice, movable=hole <= 0 and not beside)
        data = savefig_bytes(fig, fmt, dpi=resolved_dpi)
        if not want_map:
            return data, []
        width_px = struct.unpack(">I", data[16:20])[0]
        return data, _geometry(fig, ax, drawn, width_px)


def render_pie_figure(
    rings: ArrayLike,
    labels: list[str],
    *,
    hole: float = 0.0,
    colors: list[str] | None = None,
    fmt: str = "pdf",
    style: str = "default",
    dpi: int | None = None,
    title: str = "",
    options: PieOptions | None = None,
) -> bytes:
    """Render a pie (one ring, ``hole`` 0), a doughnut (``hole`` > 0) or a
    multi-ring doughnut (several rows in ``rings``, ``hole`` > 0).

    ``rings`` is an (n_rings, n_categories) array of finite, non-negative
    values; every ring must have a positive total. ``labels`` names the
    categories (legend). Raises ``ValueError`` on malformed input."""
    return _render(rings, labels, hole, colors, fmt, style, dpi, title, options, False)[0]


def render_pie_figure_map(
    rings: ArrayLike,
    labels: list[str],
    *,
    hole: float = 0.0,
    colors: list[str] | None = None,
    style: str = "default",
    dpi: int | None = None,
    title: str = "",
    options: PieOptions | None = None,
) -> tuple[bytes, list[dict[str, float]]]:
    """The PNG of ``render_pie_figure`` and every wedge's place in it
    (``_geometry``): the pie workshop's preview and its click target."""
    return _render(rings, labels, hole, colors, "png", style, dpi, title, options, True)
