"""Thin route for the Origin-style fit report: ``POST /api/fitting/report``.

No math here: validates, calls ``calc.fit_report.fit_report`` and serializes
(non-finite -> null). The client posts the finished fit's params / errors /
covar / residuals and the y it ran on, plus the same ``dy`` it fitted with
(``1/dy**2`` weights, the ``/fit`` convention via ``weights_from_dy``) or, for
Origin's direct weighting, the ``weights`` themselves.
"""

from __future__ import annotations

import math
from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc.fit_report import fit_report
from quantized.calc.fitting import weights_from_dy
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/fitting", tags=["fitting"])


class FitReportRequest(BaseModel):
    params: list[float]
    # Standard errors; null for a held/undetermined parameter.
    errors: list[float | None]
    covar: list[list[float]] | None = None
    y: list[float]
    # null = not finite (the model is undefined there); only a zero-weight
    # point may be left out of the statistics for it.
    residuals: list[float | None]
    n_free: int = Field(ge=0)
    # 1-sigma errors the fit was weighted with; null = unweighted.
    dy: list[float] | None = None
    # Origin's direct weighting: the weights themselves (>= 0; a zero weight
    # leaves its point out of N). Exclusive with ``dy``.
    weights: list[float] | None = None
    level: float = Field(default=0.95, gt=0.0, lt=1.0)


@router.post("/report")
def report(req: FitReportRequest) -> dict[str, Any]:
    """t / Prob>|t| / confidence limits, ANOVA, covariance and correlation."""
    if len(req.y) != len(req.residuals):
        raise HTTPException(status_code=422, detail="y and residuals must have the same length")
    if len(req.errors) != len(req.params):
        raise HTTPException(status_code=422, detail="errors and params must have the same length")
    if req.dy is not None and req.weights is not None:
        raise HTTPException(status_code=422, detail="send dy or weights, not both")
    if req.weights is not None and len(req.weights) != len(req.y):
        raise HTTPException(status_code=422, detail="weights and y must have the same length")
    weights = req.weights if req.dy is None else call_calc(weights_from_dy, req.dy, len(req.y))
    residuals = [math.nan if r is None else r for r in req.residuals]
    out = call_calc(
        fit_report, req.params, req.errors, req.covar, req.y, residuals, req.n_free,
        weights=None if weights is None else list(weights), level=req.level,
    )
    return to_jsonable(out)  # type: ignore[no-any-return]
