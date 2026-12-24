"""``POST /api/fitting/posterior``: MCMC posterior for a registry-model fit."""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException
from numpy.typing import NDArray
from pydantic import BaseModel

from quantized.calc.fit_bootstrap import fit_posterior
from quantized.calc.fit_models import FIT_MODELS, evaluate, with_domain_bounds
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/fitting", tags=["fitting"], route_class=OffloopJSONRoute)


class PosteriorRequest(BaseModel):
    model: str
    x: list[float]
    y: list[float]
    p0: list[float]
    num_steps: int = 10000
    burn_in: int = 1000
    seed: int = 0
    lower: list[float] | None = None
    upper: list[float] | None = None


@router.post("/posterior")
def posterior(req: PosteriorRequest) -> dict[str, Any]:
    """MCMC posterior for a registry-model fit (calc.fit_bootstrap.fit_posterior)."""
    if req.model not in FIT_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")

    def model_fcn(xa: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray(evaluate(req.model, xa, p), dtype=float)

    try:
        lower, upper = with_domain_bounds(req.model, req.lower, req.upper)
        return to_jsonable(  # type: ignore[no-any-return]
            fit_posterior(
                np.asarray(req.x, dtype=float),
                np.asarray(req.y, dtype=float),
                model_fcn,
                req.p0,
                num_steps=req.num_steps,
                burn_in=req.burn_in,
                seed=req.seed,
                lower=lower,
                upper=upper,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
