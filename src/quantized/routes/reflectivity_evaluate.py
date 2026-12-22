"""Thin route: the layer model at its current values, before any fit.

``POST /api/reflectivity/evaluate`` takes the body ``/fit`` takes and returns
what a fit would report at those values with nothing varied: per-channel model
curves, SLD profiles (magnetic ones too) and the objective at the starting
values (``calc.refl_fit.evaluate_reflectivity``). It is a starting model, not a
fit: there are no errors and no verdict. A model a fit would refuse is refused
here with the same sentence.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict

from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable
from quantized.routes.reflectivity import _check_units
from quantized.routes.reflectivity_models import (
    ReflFitCurveOut,
    ReflFitProfileOut,
    ReflFitRequest,
    ReflMagneticProfileOut,
    ReflSetOut,
)

router = APIRouter(prefix="/api/reflectivity", tags=["reflectivity"])


class ReflEvaluateResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    curves: list[ReflFitCurveOut]
    sets: list[ReflSetOut] | None = None
    sld_profiles: list[ReflFitProfileOut]
    magnetic_profiles: list[ReflMagneticProfileOut] | None = None
    chi2: float | None = None
    reduced_chi2: float | None = None
    sum_sq_log: float | None = None
    reduced_sum_sq_log: float | None = None
    n_points: int
    weighting: str
    warnings: list[str] = []


@router.post("/evaluate", response_model=ReflEvaluateResponse, response_model_exclude_unset=True)
def evaluate_route(req: ReflFitRequest) -> dict[str, Any]:
    """The model at the request's values (``vary`` and bounds ignored); no fit is run."""
    _check_units(req, "evaluation")
    out = call_calc(
        evaluate_reflectivity,
        [p.model_dump() for p in req.parameters],
        [c.model_dump() for c in req.channels],
        weighting=req.weighting,
        graded=[g.model_dump() for g in req.graded],
        repeats=[r.model_dump() for r in req.repeats],
    )
    result: dict[str, Any] = to_jsonable(out)
    return result
