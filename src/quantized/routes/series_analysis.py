"""Thin routes for analyses over a measured series.

``POST /api/relaxation/compare`` fits relaxation times against temperature
with the Arrhenius and Vogel-Fulcher-Tammann laws (``calc.relaxation``).

``POST /api/peaks/track`` follows one peak through an ordered series of scans
(``calc.peak_track``). The scans are posted as arrays, like the other
multi-dataset routes (global fit, batch integrate), under one total point cap.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

from quantized.calc.peak_track import track_peak
from quantized.calc.relaxation import compare_relaxation, relaxation_details
from quantized.routes._errors import call_calc
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api", tags=["series"], route_class=OffloopJSONRoute)

TRACK_MAX_SERIES = 500
TRACK_MAX_POINTS = 2_000_000
RELAXATION_MAX_POINTS = 100_000


class TrackSeries(BaseModel):
    x: list[float]
    y: list[float]


class TrackPeakRequest(BaseModel):
    """``series`` in tracking order. ``window`` is the search half-width in x
    units (0 = 5 % of each scan's x range)."""

    series: list[TrackSeries] = Field(min_length=1, max_length=TRACK_MAX_SERIES)
    seed_position: float = Field(allow_inf_nan=False)
    window: float = Field(default=0.0, ge=0.0, allow_inf_nan=False)
    shape: Literal["gaussian", "lorentzian"] = "gaussian"
    min_height: float = Field(default=0.0, allow_inf_nan=False)
    follow: bool = True
    baseline: Literal["none", "linear"] = "none"

    @model_validator(mode="after")
    def _sizes(self) -> TrackPeakRequest:
        for k, s in enumerate(self.series):
            if len(s.x) != len(s.y):
                raise ValueError(f"series {k + 1}: x and y must have the same length")
        if sum(len(s.x) for s in self.series) > TRACK_MAX_POINTS:
            raise ValueError(f"the series hold more than {TRACK_MAX_POINTS} points in total")
        return self


@router.post("/peaks/track")
def track(req: TrackPeakRequest) -> dict[str, Any]:
    """Follow one peak across the posted scans; a scan with no acceptable peak
    has null values and a ``reason``."""
    if not any(s.x for s in req.series):
        raise HTTPException(status_code=422, detail="no data points were sent")
    result = call_calc(
        track_peak,
        [(s.x, s.y) for s in req.series],
        req.seed_position,
        window=req.window,
        shape=req.shape,
        min_height=req.min_height,
        follow=req.follow,
        baseline=req.baseline,
    )
    return to_jsonable(result)  # type: ignore[no-any-return]


class RelaxationRequest(BaseModel):
    """Temperatures (K) and the relaxation time measured at each."""

    temperature: list[float] = Field(max_length=RELAXATION_MAX_POINTS)
    relaxation_time: list[float] = Field(max_length=RELAXATION_MAX_POINTS)


@router.post("/relaxation/compare")
def relaxation(req: RelaxationRequest) -> dict[str, Any]:
    """Arrhenius and VFT fits, ranked by BIC, each model with its parameters'
    1-sigma errors and its fitted times at the posted temperatures."""
    result = call_calc(compare_relaxation, req.temperature, req.relaxation_time)
    details = call_calc(relaxation_details, req.temperature, req.relaxation_time, result)
    for key, extra in details.items():
        result[key] = {**result[key], **extra}
    return to_jsonable(result)  # type: ignore[no-any-return]
