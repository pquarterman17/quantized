"""Response schema of ``POST /api/peaks/model-fit`` (split out of ``routes/peaks.py``)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from quantized.routes._peakrange import PeakRangeNoteOut

Column = list[float | None]


class PeakModelParameterOut(BaseModel):
    name: str
    value: float | None
    stderr: float | None
    vary: bool
    tie: str | None
    at_bound: bool
    tie_op: str | None = None
    tie_coef: float | None = None
    tie_coef_stderr: float | None = None
    tie_coef_vary: bool = False


class PeakModelPeakOut(BaseModel):
    """Derived per-peak quantities with delta-method standard errors."""

    id: str
    shape: str
    center: float | None
    center_stderr: float | None
    height: float | None
    height_stderr: float | None
    fwhm: float | None
    fwhm_stderr: float | None
    area: float | None
    area_stderr: float | None


class PeakModelBackgroundOut(BaseModel):
    kind: str
    x_ref: float


class PeakModelMetrics(BaseModel):
    """``chi2``/``reduced_chi2`` only for a weighted fit; ``ssr`` always."""

    objective: Literal["ssr", "chi2"]
    n_points: int
    n_free: int
    dof: int
    ssr: float | None
    reduced_ssr: float | None
    chi2: float | None
    reduced_chi2: float | None
    r_squared: float | None
    adj_r_squared: float | None
    aic: float | None
    bic: float | None


class PeakModelCurves(BaseModel):
    """On the fitted points; ``components`` are the peaks without background."""

    x: Column
    y: Column
    y_err: Column | None
    model: Column
    background: Column
    components: list[Column]
    residual: Column
    normalized_residual: Column | None


class PeakModelFitResponse(BaseModel):
    parameters: list[PeakModelParameterOut]
    free: list[str]
    correlation: list[list[float | None]]
    peaks: list[PeakModelPeakOut]
    background: PeakModelBackgroundOut
    weighted: bool
    metrics: PeakModelMetrics
    success: bool
    message: str
    n_evaluations: int
    x_range: list[float]
    n_dropped: int
    n_excluded: int
    curves: PeakModelCurves
    warnings: list[str]
    peak_range_notes: list[PeakRangeNoteOut] = []
