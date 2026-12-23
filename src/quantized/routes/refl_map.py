"""Thin route for "reflectivity from a detector map". Wraps ``calc.refl_map_extract``.

Stateless: the window posts the map (once; later calls send its dataset
handle, see ``routes/_datasetcache``) and the options, and gets the
reflectivity curve (a DataStruct payload with Q, R, dR, dQ) and the details
record (ridge offset with its error, per-angle band and window positions in
2theta, flags, warnings).
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from quantized.calc.refl_map_extract import MapOptions, extract_reflectivity
from quantized.routes._datasetcache import CachedDatasetRequest, resolve_or_409
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import datastruct_payload, to_jsonable
from quantized.routes._reflmapcache import cached_prepare

router = APIRouter(prefix="/api/refl-map", tags=["refl-map"], route_class=OffloopJSONRoute)


class ReflMapOptions(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="forbid")

    wavelength: float | None = Field(default=None, gt=0)
    background: Literal["line", "mean"] = "line"
    band_half_width: float | None = Field(default=None, gt=0, alias="bandHalfWidth")
    gap: float | None = Field(default=None, ge=0)
    window: float | None = Field(default=None, gt=0)
    ridge_offset: float | None = Field(default=None, alias="ridgeOffset")
    max_offset: float = Field(default=0.3, gt=0, alias="maxOffset")
    theta_offset: float | None = Field(default=None, alias="thetaOffset")
    use_estimated_offset: bool = Field(default=False, alias="useEstimatedOffset")
    dead_time: float | None = Field(default=None, gt=0, alias="deadTime")
    incident_rate: float | None = Field(default=None, gt=0, alias="incidentRate")
    incident_rate_err: float = Field(default=0.0, ge=0, alias="incidentRateErr")
    footprint: bool = False
    beam_width: float = Field(default=0.0, ge=0, alias="beamWidth")
    sample_length: float = Field(default=0.0, ge=0, alias="sampleLength")
    profile: Literal["tophat", "gaussian"] = "tophat"
    resolution: Literal["auto", "ridge", "slits", "given", "none"] = "auto"
    divergence_sigma: float | None = Field(default=None, gt=0, alias="divergenceSigma")
    direct_beam: bool = Field(default=True, alias="directBeam")
    follow_trend: bool = Field(default=False, alias="followTrend")


class ReflMapRequest(CachedDatasetRequest):
    #: Skip the self checks (two more passes over the map): for the live curve while dragging.
    quick: bool = False
    options: ReflMapOptions = ReflMapOptions()


@router.post("/extract", response_model=dict[str, Any])
def extract(req: ReflMapRequest) -> JSONResponse:
    """The reflectivity curve of a low-angle detector map; 422 says plainly why not."""
    try:
        ds, handle = resolve_or_409(req)
        opt = MapOptions(**req.options.model_dump())
        prepared = cached_prepare(handle, ds, opt)
        curve, details = extract_reflectivity(ds, opt, checks=not req.quick, prepared=prepared)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    # Already plain JSON values: returned as a response so FastAPI does not walk the 1.5 MB again.
    return JSONResponse(
        {"curve": datastruct_payload(curve), "details": to_jsonable(details)},
        headers={"X-Dataset-Handle": handle} if handle is not None else None,
    )
