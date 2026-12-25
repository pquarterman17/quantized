"""Thin corrections route: DataStruct + params -> corrected DataStruct.

Validate, call ``calc.corrections.apply_corrections`` (the pure 8-step pipeline),
serialize. No algorithms here — the math lives in calc/. The request ``params``
mirror the MATLAB ``correctionParams`` struct (camelCase on the wire); the typed
model below is the API contract and is dumped back to that exact key set.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt

from quantized.calc.corrections import apply_corrections
from quantized.datastruct import DataStruct
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import DataStructResponse, datastruct_payload

router = APIRouter(prefix="/api/corrections", tags=["corrections"], route_class=OffloopJSONRoute)


class CorrectionParams(BaseModel):
    """Correction-pipeline parameters (all optional; mirror MATLAB ``params``).

    Wire names are camelCase (aliases); unset fields are dropped so the calc
    layer falls back to its own defaults (e.g. NaN ``xTrim*`` = no trim).
    """

    model_config = ConfigDict(populate_by_name=True)

    x_off: float | None = Field(default=None, alias="xOff")
    y_off: float | None = Field(default=None, alias="yOff")
    bg_slope: float | None = Field(default=None, alias="bgSlope")
    bg_int: float | None = Field(default=None, alias="bgInt")
    bg_poly: list[float] | None = Field(default=None, alias="bgPoly")
    x_trim_min: float | None = Field(default=None, alias="xTrimMin")
    x_trim_max: float | None = Field(default=None, alias="xTrimMax")
    is_neutron: bool | None = Field(default=None, alias="isNeutron")
    is_mag: bool | None = Field(default=None, alias="isMag")
    field_unit: str | None = Field(default=None, alias="fieldUnit")
    moment_unit: str | None = Field(default=None, alias="momentUnit")
    sample_mass: float | None = Field(default=None, alias="sampleMass")
    sample_volume: float | None = Field(default=None, alias="sampleVolume")
    # Which columns momentUnit applies to (calc.corrections_mag): moment / all / recorded.
    moment_columns: str | None = Field(default=None, alias="momentColumns")
    smooth_enabled: bool | None = Field(default=None, alias="smoothEnabled")
    smooth_window: int | None = Field(default=None, alias="smoothWindow")
    smooth_method: str | None = Field(default=None, alias="smoothMethod")
    smooth_poly_order: StrictInt | None = Field(default=None, alias="smoothPolyOrder")
    norm_method: str | None = Field(default=None, alias="normMethod")
    norm_reference_value: float | None = Field(default=None, alias="normReferenceValue")
    norm_reference_min: float | None = Field(default=None, alias="normReferenceMin")
    norm_reference_max: float | None = Field(default=None, alias="normReferenceMax")
    detrend_order: StrictInt | None = Field(default=None, alias="detrendOrder")
    derivative_mode: str | None = Field(default=None, alias="derivativeMode")
    # Optional subset for the signal-only stages (smooth / normalize /
    # derivative). Other correction stages still apply to the whole dataset.
    # Absent preserves the established all-measured-channels behavior.
    signal_channels: list[StrictInt] | None = Field(default=None, alias="signalChannels")
    # Worksheet audit #9: blank the transformed channels' bound Y errors
    # instead of propagating them (the only option for a nonlinear step).
    drop_y_uncertainty: bool | None = Field(default=None, alias="dropYUncertainty")
    # GOTO additions (new features beyond MATLAB parity):
    # #2 anchor-point baseline subtraction ((x, y) pairs + interp method).
    bg_anchors: list[list[float]] | None = Field(default=None, alias="bgAnchors")
    bg_anchor_method: str | None = Field(default=None, alias="bgAnchorMethod")
    # #7b XRR/NR beam-footprint correction (beam width / sample length share
    # one length unit; footprintTwoTheta reads x as the detector angle 2theta).
    footprint_w: float | None = Field(default=None, alias="footprintW")
    footprint_l: float | None = Field(default=None, alias="footprintL")
    footprint_two_theta: bool | None = Field(default=None, alias="footprintTwoTheta")
    # MAIN_PLAN #37 arbitrary rescaling. Always the literal MULTIPLIER — the UI
    # offers x/÷ and stores 1/v for a division, so there is exactly one stored
    # representation and no second field to drift out of sync. Absent or 1.0 is
    # a no-op; zero/non-finite is rejected by calc (-> 422).
    x_scale: float | None = Field(default=None, alias="xScale")
    y_scale: float | None = Field(default=None, alias="yScale")


class CorrectionsRequest(BaseModel):
    dataset: dict[str, Any]
    params: CorrectionParams = Field(default_factory=CorrectionParams)
    bg_dataset: dict[str, Any] | None = None
    bg_interp: str = "linear"
    error_bindings: list[dict[str, Any]] | None = None


@router.post("/apply", response_model=dict[str, Any], response_class=DataStructResponse)
def apply(req: CorrectionsRequest) -> Response:
    """Apply the correction pipeline to a posted DataStruct."""
    try:
        ds = DataStruct.from_dict(req.dataset)
        bg = DataStruct.from_dict(req.bg_dataset) if req.bg_dataset else None
        params = req.params.model_dump(by_alias=True, exclude_none=True)
        out = apply_corrections(
            ds,
            params,
            bg_dataset=bg,
            bg_interp=req.bg_interp,
            error_bindings=req.error_bindings,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return DataStructResponse(datastruct_payload(out))
