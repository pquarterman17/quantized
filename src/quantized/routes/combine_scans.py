"""Thin route for "Combine scans". Wraps ``calc.combine_scans``.

Stateless: the window (or a derived worksheet's recipe) posts the scans, the
backgrounds and the options and gets the joined curve per cross section.
"""

from __future__ import annotations

from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from quantized.calc.combine_scans import (
    Options,
    ScanInput,
    combine_by_curve,
    looks_like_background,
)
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/combine-scans", tags=["combine-scans"])


class ScanModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str
    x: list[float]
    y: list[float]
    y_unit: Literal["counts", "rate"] = Field(default="counts", alias="yUnit")
    # seconds (or monitor counts): one number, one per point, or absent
    exposure: float | list[float] | None = None
    err: list[float] | None = None
    attenuation: float | list[float] = 1.0
    x_unit: str = Field(default="", alias="xUnit")
    quantity: str = "intensity"
    curve: str = ""
    dx: list[float] | None = None
    footprint_done: bool = Field(default=False, alias="footprintDone")
    scale: float | None = None
    # indices (into ``backgrounds``) of the background scans for THIS scan
    bg: list[int] | None = None
    # which scan (file) this column is from; needed by ``sharedScale``
    scan: int | None = None


class OptionsModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    bg_factor: float = Field(default=1.0, alias="bgFactor")
    outside_bg: Literal["drop", "hold"] = Field(default="drop", alias="outsideBg")
    footprint: bool = False
    x_mode: Literal["theta", "two_theta", "q"] = Field(default="theta", alias="xMode")
    wavelength: float | None = None
    beam_width: float = Field(default=0.0, alias="beamWidth")
    sample_length: float = Field(default=0.0, alias="sampleLength")
    profile: Literal["tophat", "gaussian"] = "tophat"
    overlap: Literal["join", "first", "last", "both"] = "join"
    min_snr: float = Field(default=3.0, alias="minSnr")
    min_pairs: int = Field(default=3, ge=1, alias="minPairs")
    normalize: bool = False
    plateau: tuple[float, float] | None = None
    # one scale per scan for all its curves; off keeps older recipes as they were
    shared_scale: bool = Field(default=False, alias="sharedScale")


class CombineRequest(BaseModel):
    scans: list[ScanModel]
    backgrounds: list[ScanModel] = []
    options: OptionsModel = OptionsModel()


def _scan(m: ScanModel) -> ScanInput:
    def opt(v: Any) -> Any:
        return None if v is None else np.asarray(v, dtype=float)

    exposure = m.exposure if not isinstance(m.exposure, list) else np.asarray(m.exposure, float)
    att = m.attenuation if not isinstance(m.attenuation, list) else np.asarray(m.attenuation, float)
    return ScanInput(
        name=m.name,
        x=np.asarray(m.x, float),
        y=np.asarray(m.y, float),
        y_unit=m.y_unit,
        exposure=exposure,
        err=opt(m.err),
        attenuation=att,
        x_unit=m.x_unit,
        quantity=m.quantity,
        curve=m.curve,
        dx=opt(m.dx),
        footprint_done=m.footprint_done,
        scale=m.scale,
        bg=m.bg,
        scan=m.scan,
    )


@router.post("/combine")
def combine(req: CombineRequest) -> dict[str, Any]:
    """Join the scans (one result per curve) with honest error bars."""
    try:
        res = combine_by_curve(
            [_scan(s) for s in req.scans],
            [_scan(b) for b in req.backgrounds],
            Options(**req.options.model_dump()),
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"curves": to_jsonable(res)}


@router.post("/suggest-backgrounds")
def suggest(req: CombineRequest) -> dict[str, Any]:
    """Indices of scans that look like backgrounds (a suggestion only)."""
    scans = [_scan(s) for s in req.scans]
    return {"indices": looks_like_background([s.name for s in scans], scans)}
