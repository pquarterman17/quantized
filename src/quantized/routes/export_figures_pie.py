"""Pie / doughnut figure routes (``calc.figure_pie``): the export, and the PNG
preview with every wedge's place in it (the click target of the pie popup).

Split out of ``export_figures_aux`` to keep it under the module ceiling. The
preview sends the very body Export sends, so screen and file agree.
"""

from __future__ import annotations

import base64
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from quantized.heavy_import import heavy_imports
from quantized.routes._errors import call_calc
from quantized.routes._export_common import (
    _DPI_MAX,
    _DPI_MIN,
    _FIGURE_MIME,
    _attachment,
    _safe_name,
)

router = APIRouter(prefix="/api/export", tags=["export"])

_PIE_MAX_RINGS = 64
_PIE_MAX_WEDGES = 2000  # = calc.figure_pie.MAX_PIE_WEDGES (calc checks the product)


class PieFigureRequest(BaseModel):
    # (n_rings, n_categories) wedge values, first ring innermost
    rings: list[Annotated[list[float], Field(max_length=_PIE_MAX_WEDGES)]] = Field(
        max_length=_PIE_MAX_RINGS
    )
    labels: list[str] = Field(max_length=_PIE_MAX_WEDGES)  # one per category (legend)
    hole: float = Field(0.0, ge=0.0, lt=1.0)  # hole radius / outer radius
    # per-category colours (the client's theme series tokens, a slice's own colour)
    colors: list[str] | None = Field(default=None, max_length=_PIE_MAX_WEDGES)
    fmt: str = "pdf"
    style: str = "default"
    dpi: int | None = None
    title: str = ""
    filename: str = "pie"
    # the pie's options (calc.figure_pie_options.PieOptions); the defaults are the old drawing
    start_angle: float = Field(90.0, ge=0.0, le=360.0)  # degrees counter-clockwise from 3 o'clock
    clockwise: bool = True
    label_place: Literal["auto", "off", "slice", "beside"] = "auto"
    label_parts: list[Literal["name", "value", "percent"]] = Field(
        default=["percent"], min_length=1, max_length=3
    )
    value_decimals: int | None = Field(default=None, ge=0, le=8)
    percent_decimals: int = Field(1, ge=0, le=6)
    min_percent: float = Field(3.0, ge=0.0, le=100.0)
    legend: bool = True
    size: float = Field(1.0, ge=0.2, le=1.0)
    # a slice's pull-out as a fraction of the radius
    pull: list[float] | None = Field(default=None, max_length=_PIE_MAX_WEDGES)
    edge_colors: list[str | None] | None = Field(default=None, max_length=_PIE_MAX_WEDGES)
    edge_widths: list[float | None] | None = Field(default=None, max_length=_PIE_MAX_WEDGES)


def _options(req: PieFigureRequest) -> Any:
    with heavy_imports("quantized.calc.figure_pie_options"):
        from quantized.calc.figure_pie_options import PieOptions

    def tup(v: list[Any] | None) -> tuple[Any, ...] | None:
        return None if v is None else tuple(v)

    return PieOptions(
        start_angle=req.start_angle, clockwise=req.clockwise, label_place=req.label_place,
        label_parts=tuple(req.label_parts), value_decimals=req.value_decimals,
        percent_decimals=req.percent_decimals, min_percent=req.min_percent, legend=req.legend,
        size=req.size, pull=tup(req.pull), edge_colors=tup(req.edge_colors),
        edge_widths=tup(req.edge_widths),
    )


def _dpi(req: PieFigureRequest) -> int | None:
    return max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None


@router.post("/pie-figure")
def export_pie_figure(req: PieFigureRequest) -> Response:
    """Render a pie / (multi-ring) doughnut chart (PDF/SVG/PNG/TIFF): the pie
    workshop's export, and an Origin pie / doughnut layer's publication path
    (``calc.figure_pie``)."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(
            status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}"
        )
    with heavy_imports("quantized.calc.figure_pie"):
        from quantized.calc.figure_pie import render_pie_figure  # lazy: matplotlib

    img = call_calc(render_pie_figure,
        req.rings, req.labels, hole=req.hole, colors=req.colors,
        fmt=req.fmt, style=req.style, dpi=_dpi(req), title=req.title, options=_options(req),
    )
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )


@router.post("/pie-figure-map")
def export_pie_figure_map(req: PieFigureRequest) -> dict[str, Any]:
    """The pie workshop's preview: the PNG of ``/pie-figure`` (base64) and each
    wedge's place in it (``ring``, ``index``, centre, radii in pixels, angles
    in degrees), from the same draw. ``fmt`` is ignored (always PNG)."""
    with heavy_imports("quantized.calc.figure_pie"):
        from quantized.calc.figure_pie import render_pie_figure_map  # lazy: matplotlib

    png, wedges = call_calc(render_pie_figure_map,
        req.rings, req.labels, hole=req.hole, colors=req.colors,
        style=req.style, dpi=_dpi(req), title=req.title, options=_options(req),
    )
    return {"image": base64.b64encode(png).decode("ascii"), "wedges": wedges}
