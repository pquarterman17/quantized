"""A statistics panel of a figure page (F-564): the statplot figure request, as the arguments
``calc.figure_statplots.draw_statplot_axes`` takes. The request is the one the full-page Statistics
view sends for its own export (``/statplot-figure``), read with the same rules, so a panel and that
export cannot differ in groups, order, names, colours, marks or range. Only the grouped kinds of an
Origin page (box, violin, strip) are drawn here; any other request is refused."""

from __future__ import annotations

from typing import Any

from fastapi import HTTPException

from quantized.heavy_import import heavy_imports
from quantized.routes.export_axis_table import axis_style_dict as _axis_style
from quantized.routes.export_statplots import StatplotFigureRequest
from quantized.routes.export_statplots_box import box_layout_wire
from quantized.routes.export_statplots_marks import page_marks_of

PAGE_STAT_KINDS = ("box", "violin", "strip")


def statplot_panel_args(req: StatplotFigureRequest, title: str | None = None) -> dict[str, Any]:
    """``draw_statplot_axes``'s arguments for ``req`` (``title`` overrides the request's own)."""
    if req.kind not in PAGE_STAT_KINDS:
        why = f"a page panel draws {PAGE_STAT_KINDS}, not {req.kind!r}"
        raise HTTPException(status_code=422, detail=why)
    if req.facets or req.dist3 or req.marginal or req.ridgeline or req.cdf or req.rug:
        why = "a page panel draws one flat box, violin or strip plot"
        raise HTTPException(status_code=422, detail=why)
    with heavy_imports("quantized.calc.figure_stat_colors"):
        from quantized.calc.figure_stat_colors import position_colors
    data = [list(g) for g in req.data]  # type: ignore[arg-type]
    return {
        "kind": req.kind,
        "data": data,
        "labels": req.labels,
        "dist": req.dist,
        "bins": req.bins,
        "fit": req.fit,
        "title": req.title if title is None else title,
        "x_label": req.x_label,
        "y_label": req.y_label,
        "y_domain": req.y_domain,
        "show_points": req.show_points,
        "point_row_indices": req.point_row_indices,
        "show_mean_ci": req.show_mean_ci,
        "show_connect_means": req.show_connect_means,
        "show_n": req.show_n,
        "connect_breaks": req.connect_breaks,
        "marks": req.marks(),
        "axis_style": _axis_style(req.axis_style),
        "colors": position_colors(req.color_levels, req.palette, len(data)),
        "comparisons": req.comparisons.model_dump() if req.comparisons else None,
        "page_marks": page_marks_of(
            req.color_legend,
            req.page_stars,
            req.palette,
            req.legend_loc,
            req.page_brackets,
            req.legend_at,
            req.legend_rows,
            req.color_legend_fills,
        ),
        "x_positions": req.x_positions,
        "box_layout": box_layout_wire(req.box_layout),
        "notes": req.stat_notes.model_dump() if req.stat_notes else None,
        "y_range": _domain(req),
    }


def _domain(req: StatplotFigureRequest) -> tuple[float, float] | None:
    """The value span the canvas drew (``stat_axes.y.domain``), sent with a panel's notes."""
    axes = req.stat_axes
    return axes.y.domain if axes is not None and req.stat_notes is not None else None
