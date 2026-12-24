"""Thin outlier-screening routes (JMP_GAP_PLAN J9). Wraps ``calc.stats_outliers``.

Same ``/api/stats`` prefix as ``routes/stats.py``; split into its own module
per the 500-line god-module ceiling (mirrors ``routes/stats_design.py``).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException
from numpy.typing import NDArray
from pydantic import BaseModel

from quantized.calc.stats_outliers import dixon_q_test, grubbs_test, mad_outliers, rosner_test
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/stats", tags=["stats"])


# One entry per row; null = a missing value (JSON has no NaN). The calc screens the
# finite ones and reports the rest in ``excluded_indices``, so positions are kept.
Values = list[float | None]


def _array(x: Values) -> NDArray[np.float64]:
    return np.asarray(x, dtype=float)  # None -> NaN


def _wrap(result: dict[str, Any]) -> dict[str, Any]:
    return to_jsonable(result)  # type: ignore[no-any-return]


class GrubbsRequest(BaseModel):
    x: Values
    alpha: float = 0.05
    tail: str = "two-sided"


class RosnerRequest(BaseModel):
    x: Values
    k: int
    alpha: float = 0.05


class DixonQRequest(BaseModel):
    x: Values
    alpha: float = 0.05


class MadOutliersRequest(BaseModel):
    x: Values
    threshold: float = 3.5


@router.post("/grubbs")
def grubbs_route(req: GrubbsRequest) -> dict[str, Any]:
    """Grubbs' test for a single outlier."""
    try:
        return _wrap(grubbs_test(_array(req.x), alpha=req.alpha, tail=req.tail))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/rosner")
def rosner_route(req: RosnerRequest) -> dict[str, Any]:
    """Generalized ESD test (Rosner) for up to k outliers."""
    try:
        return _wrap(rosner_test(_array(req.x), req.k, alpha=req.alpha))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/dixon-q")
def dixon_q_route(req: DixonQRequest) -> dict[str, Any]:
    """Dixon's Q test for a single outlier in a small sample (3 <= n <= 30)."""
    try:
        return _wrap(dixon_q_test(_array(req.x), alpha=req.alpha))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/mad-outliers")
def mad_outliers_route(req: MadOutliersRequest) -> dict[str, Any]:
    """Robust modified z-score (MAD-based) outlier flagging."""
    try:
        return _wrap(mad_outliers(_array(req.x), threshold=req.threshold))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
