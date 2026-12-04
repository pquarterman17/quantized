"""``POST /api/export/picture-figure``: a stored true-colour picture as a publication figure.

The browser posts the picture it holds (the base64 PNG of ``metadata.picture``), its limits,
titles, scale
bar and notes. Nothing here reads a path: the bytes arrive in the request, and
``decode_picture_png`` checks
the text length, the PNG header's pixel count and the mode BEFORE any pixel is decoded. Rendering is
``calc.figure_picture``; this file validates and serializes (thin route).
"""

from __future__ import annotations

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
from quantized.routes.export_figures_aux import MapLabel, MapScaleBar

router = APIRouter(prefix="/api/export", tags=["export"])

_MAX_B64 = 17_000_000  # about 12 MB of PNG, the decoder's own bound (``decode_picture_png``)


class PictureFigureRequest(BaseModel):
    png: str = Field(max_length=_MAX_B64)
    x: list[float] | None = Field(default=None, min_length=2, max_length=2)
    y: list[float] | None = Field(default=None, min_length=2, max_length=2)
    title: str = Field(default="", max_length=300)
    x_label: str = Field(default="", max_length=200)
    y_label: str = Field(default="", max_length=200)
    scale_bar: MapScaleBar | None = None
    labels: list[MapLabel] | None = Field(default=None, max_length=200)
    fmt: str = "png"
    style: str = "default"
    dpi: int | None = None
    width_in: float | None = Field(default=None, gt=0, le=40)
    height_in: float | None = Field(default=None, gt=0, le=40)
    filename: str = "picture"


@router.post("/picture-figure")
def export_picture_figure(req: PictureFigureRequest) -> Response:
    if req.fmt not in _FIGURE_MIME:
        raise HTTPException(status_code=422, detail=f"fmt must be one of {sorted(_FIGURE_MIME)}")
    dpi = max(_DPI_MIN, min(_DPI_MAX, req.dpi)) if req.dpi is not None else None
    with heavy_imports("quantized.calc.figure_picture"):
        from quantized.calc.figure_picture import render_picture_figure  # lazy: matplotlib is heavy

    data = call_calc(
        render_picture_figure,
        req.png,
        x=req.x,
        y=req.y,
        title=req.title,
        x_label=req.x_label,
        y_label=req.y_label,
        fmt=req.fmt,
        style=req.style,
        dpi=dpi,
        width_in=req.width_in,
        height_in=req.height_in,
        scale_bar=req.scale_bar.model_dump() if req.scale_bar else None,
        labels=[lab.model_dump() for lab in req.labels] if req.labels else None,
    )
    return Response(
        content=data,
        media_type=_FIGURE_MIME[req.fmt],
        headers=_attachment(_safe_name(req.filename, f".{req.fmt}")),
    )
