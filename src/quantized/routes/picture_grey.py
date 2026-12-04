"""``POST /api/map-ops/picture-grey``: the grey matrix of a stored true-colour picture.

The browser posts the picture it holds (the base64 PNG of ``metadata.picture``) and its limits.
The numbers are ``io.image_picture.picture_grey_book``'s, so they are exactly what opening the
same image as a grey map gives. No path is read: the text is size-checked from the PNG header
before any pixel is decoded (``decode_picture_png``)."""

from __future__ import annotations

from fastapi import APIRouter, Response
from pydantic import BaseModel, Field

from quantized.io.image_picture import picture_grey_book
from quantized.routes._errors import call_calc
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import DataStructResponse, datastruct_payload

router = APIRouter(prefix="/api/map-ops", tags=["map-ops"], route_class=OffloopJSONRoute)


class PictureGreyRequest(BaseModel):
    png: str = Field(max_length=17_000_000)
    x: list[float] | None = Field(default=None, min_length=2, max_length=2)
    y: list[float] | None = Field(default=None, min_length=2, max_length=2)


@router.post("/picture-grey", response_model=dict[str, object], response_class=DataStructResponse)
def picture_grey(req: PictureGreyRequest) -> Response:
    ds = call_calc(picture_grey_book, req.png, req.x, req.y)
    return DataStructResponse(datastruct_payload(ds))
