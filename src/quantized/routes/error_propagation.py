"""``POST /api/errors/propagate``: uncertainty of an expression of measured
quantities (``calc.errors``). The expression is read by the safe equation
parser, never ``eval``."""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from quantized.calc.errors import propagate_expression
from quantized.routes._errors import call_calc
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/errors", tags=["errors"], route_class=OffloopJSONRoute)

MAX_QUANTITIES = 50


class Quantity(BaseModel):
    name: str = Field(max_length=64)
    value: float = Field(allow_inf_nan=False)
    error: float = Field(ge=0.0, allow_inf_nan=False)


class PropagateRequest(BaseModel):
    expression: str = Field(min_length=1, max_length=2000)
    quantities: list[Quantity] = Field(min_length=1, max_length=MAX_QUANTITIES)
    # "linear" = first-order Taylor; "montecarlo" = 10 000 seeded draws.
    method: Literal["linear", "montecarlo"] = "linear"
    n_samples: int = Field(default=10_000, ge=100, le=100_000)
    confidence: float = Field(default=0.95, gt=0.0, lt=1.0)


@router.post("/propagate")
def propagate(req: PropagateRequest) -> dict[str, Any]:
    """Value, propagated 1-sigma, each input's share of the variance and (Monte
    Carlo) a confidence interval."""
    result = call_calc(
        propagate_expression,
        req.expression,
        [q.name for q in req.quantities],
        [q.value for q in req.quantities],
        [q.error for q in req.quantities],
        method=req.method,
        n_samples=req.n_samples,
        confidence=req.confidence,
    )
    return to_jsonable(result)  # type: ignore[no-any-return]
