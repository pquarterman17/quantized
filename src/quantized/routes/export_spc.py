"""SPC control-chart figure export (WORKBENCH gap audit 3.2).

Pre-aggregated numbers in (the ``/api/stats/control-chart`` result: the SAME per-point
limit arrays the result table and the on-screen chart show), image bytes out; the
renderer is ``calc.figure_spc``. PDF/SVG/PNG/TIFF; filenames are sanitized.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from quantized.heavy_import import heavy_imports
from quantized.routes._errors import CALC_ERRORS_WITH_LOCK, raise_calc_error
from quantized.routes._export_common import (
    _DPI_MAX,
    _DPI_MIN,
    _FIGURE_MIME,
    FigureInches,
    _attachment,
    _safe_name,
)

router = APIRouter(prefix="/api/export", tags=["export"])


class SpcPanelWire(BaseModel):
    name: str
    values: list[float | None]
    center: float
    center_line: list[float | None] | None = None
    ucl: list[float | None]
    lcl: list[float | None]
    beyond_limits: list[int] = Field(default_factory=list)
    flagged: list[int] = Field(default_factory=list)


class SpcChartFigureRequest(BaseModel):
    panels: list[SpcPanelWire]
    phases: list[str] | None = None
    limits_mode: str = "computed"
    point_labels: list[str] | None = None
    title: str = ""
    fmt: str = "pdf"
    style: str = "default"
    dpi: int | None = None
    width_in: FigureInches | None = None
    height_in: FigureInches | None = None
    filename: str = "control-chart"


@router.post("/spc-chart-figure")
def export_spc_chart_figure(req: SpcChartFigureRequest) -> Response:
    """Render a control chart (stepped per-point limits, Phase I / II) as a figure."""
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}")
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    try:
        with heavy_imports("quantized.calc.figure_spc"):
            from quantized.calc.figure_spc import render_spc_chart_figure  # lazy

        panels: list[dict[str, Any]] = [p.model_dump() for p in req.panels]
        img = render_spc_chart_figure(
            panels,
            phases=req.phases,
            limits_mode=req.limits_mode,
            point_labels=req.point_labels,
            title=req.title,
            fmt=req.fmt,
            style=req.style,
            dpi=dpi,
            width_in=req.width_in,
            height_in=req.height_in,
        )
    except CALC_ERRORS_WITH_LOCK as exc:
        raise_calc_error(exc)
    return Response(
        content=img,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )
