"""Faceted export of the marginal scatter: the Stat Stage's "facet by" grid for it.

One marginal plot per facet level on the same ``ceil(sqrt(n))`` grid the other faceted exports use
(``figure_facets_grid``). Each panel is the plot drawn alone from that level's rows
(``figure_dist2.draw_marginal``, placed in the panel's grid cell): the scatter, both strips and the
opt-in group / colour / size encodings of its own rows. The panel title is the facet label and the
axis titles are shared, as in every faceted figure. A panel whose explicit bin start leaves points
out of a strip adds to ONE figure note (``statplots_binwidth.below_start_facets_note``), drawn in
PNG, SVG and PDF alike.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from quantized.calc.figure_dist2 import draw_marginal
from quantized.calc.figure_facets_grid import _grid_setup, _grid_shape
from quantized.calc.figure_group_notes import add_caveat, supxlabel_above_caveat
from quantized.calc.figure_labels import safe_mathtext_label
from quantized.calc.figure_render import new_figure, render_scope, savefig_bytes
from quantized.calc.figure_text_fonts import style_figure
from quantized.calc.statplots_binwidth import below_start_facets_note

__all__ = ["render_marginal_facets_figure"]


def _color(colors: Sequence[str | None] | None, k: int) -> str:
    c = colors[k] if colors and k < len(colors) else None
    return c or f"C{k}"


def render_marginal_facets_figure(
    panels: list[dict[str, Any]],
    *,
    bins: str | int = "fd",
    title: str = "",
    x_label: str = "",
    y_label: str = "",
    fmt: str = "pdf",
    style: str = "default",
    width_in: float | None = None,
    height_in: float | None = None,
    dpi: int | None = None,
    svg_text_as_paths: bool = False,
    text_fonts: Mapping[str, Any] | None = None,
) -> bytes:
    """Render the faceted marginal figure; each panel is ``label``, ``data`` (``[xs, ys]``),
    ``options`` (the flat request's marginal options) and ``colors``."""
    if not panels:
        raise ValueError("panels must be non-empty")
    n = len(panels)
    st, figsize, rc = _grid_setup(style, n, width_in, height_in, box_ticks=True)
    rows, cols = _grid_shape(n)
    with render_scope(rc):
        fig = new_figure(figsize=figsize)
        outer = fig.add_gridspec(rows, cols)
        below: list[tuple[str, dict[str, Any]]] = []
        for i, p in enumerate(panels):
            label = str(p.get("label", ""))
            data = p.get("data")
            if not isinstance(data, list) or len(data) != 2:
                raise ValueError(f"facet {label!r} needs two columns: x and y")
            opts = p.get("options") or {}
            colors = p.get("colors")
            counts: dict[str, int] = {}
            axes = draw_marginal(
                fig, data[0], data[1], kind=str(opts.get("kind", "histogram")), bins=bins,
                color=_color(colors, 0), title=safe_mathtext_label(label),
                group=opts.get("group"), group_labels=opts.get("group_labels"),
                group_colors=colors, color_by=opts.get("color"),
                color_label=str(opts.get("color_label") or ""), size_by=opts.get("size"),
                size_label=str(opts.get("size_label") or ""),
                color_levels=opts.get("color_levels"), size_levels=opts.get("size_levels"),
                parent=outer[i // cols, i % cols],
                bin_x=opts.get("bin_x"), bin_y=opts.get("bin_y"), box_rule=opts.get("box_rule"),
                below=counts, kind_right=opts.get("kind_right"),
            )
            below.append((label, {a: {"below_start": n} for a, n in counts.items()}))
            if not st.box_on:
                for a in axes.values():
                    a.spines["top"].set_visible(False)
                    a.spines["right"].set_visible(False)
        if title:
            fig.suptitle(safe_mathtext_label(title))
        note = below_start_facets_note(below)
        if x_label:
            supxlabel_above_caveat(fig, safe_mathtext_label(x_label), note)
        if y_label:
            fig.supylabel(safe_mathtext_label(y_label))
        style_figure(fig, text_fonts)
        fig.tight_layout(rect=add_caveat(fig, note))  # None = the default layout
        return savefig_bytes(
            fig, fmt, dpi=int(dpi) if dpi is not None else int(st.dpi),
            svg_text_as_paths=svg_text_as_paths,
        )
