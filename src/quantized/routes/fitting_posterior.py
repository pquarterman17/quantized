"""``POST /api/fitting/posterior`` (and ``/posterior/job``): MCMC posterior for
a registry-model fit."""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException, Response
from numpy.typing import NDArray
from pydantic import Field

from quantized.calc.fit_bootstrap import PosteriorCancelled, fit_posterior
from quantized.calc.fit_holds import check_vector_lengths
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._datasetrows import XYSource, source_xy
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._fit_options import open_bounds
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/fitting", tags=["fitting"], route_class=OffloopJSONRoute)


POSTERIOR_MAX_STEPS = 200_000
POSTERIOR_MAX_POINTS = 1_000_000
# The synchronous route cannot be cancelled: steps x points above this goes to the job.
POSTERIOR_SYNC_MAX_WORK = 20_000_000


class PosteriorRequest(XYSource):
    """x/y, or a dataset handle + channels + rows (XYSource). ``p0`` is the
    fitted parameters; ``fixed`` ones are not sampled."""

    model: str
    p0: list[float]
    num_steps: int = Field(default=10_000, ge=100, le=POSTERIOR_MAX_STEPS)
    burn_in: int = Field(default=1000, ge=0)
    seed: int = 0
    # null entries = unbounded on that side.
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None
    fixed: list[bool] | None = None
    # Per-point 1-sigma; scale_dy multiplies it by sqrt(reduced chi^2).
    dy: list[float] | None = None
    scale_dy: bool = False
    # Thin the returned samples to at most this many rows (statistics use all).
    max_samples: int | None = Field(default=None, ge=10, le=POSTERIOR_MAX_STEPS)


Run = Callable[[ProgressFn | None, AbortFn | None], dict[str, Any]]


def _prepare(req: PosteriorRequest, response: Response) -> tuple[Run, int]:
    """Validate and gather the inputs now (and count the points); sample when called."""
    if req.model not in FIT_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")
    names = list(FIT_MODELS[req.model]["paramNames"])
    x, y = source_xy(req, response)
    if len(x) > POSTERIOR_MAX_POINTS:
        raise HTTPException(
            status_code=422, detail=f"at most {POSTERIOR_MAX_POINTS} points can be sampled")
    try:
        check_vector_lengths(
            req.model, names, p0=req.p0, lower=req.lower, upper=req.upper, fixed=req.fixed)
        lower, upper = with_domain_bounds(
            req.model, open_bounds(req.lower, -np.inf), open_bounds(req.upper, np.inf))
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    def model_fcn(xa: NDArray[np.float64], p: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray(evaluate(req.model, xa, p), dtype=float)

    def run(progress: ProgressFn | None, abort: AbortFn | None) -> dict[str, Any]:
        def on_fraction(fraction: float) -> None:
            if progress is not None:
                progress(fraction, "sampling posterior")

        out = fit_posterior(
            x, y, model_fcn, req.p0, num_steps=req.num_steps, burn_in=req.burn_in,
            seed=req.seed, lower=lower, upper=upper,
            fixed=default_fixed(req.model, req.fixed), dy=req.dy,
            scale_dy=req.scale_dy,
            progress_callback=on_fraction, abort_check=abort)
        keep = out["samples"].shape[0]
        if req.max_samples is not None and keep > req.max_samples:
            step = math.ceil(keep / req.max_samples)
            out["samples"] = out["samples"][::step]
            out["log_posterior"] = out["log_posterior"][::step]
        return to_jsonable({**out, "paramNames": names})  # type: ignore[no-any-return]

    return run, len(x)


@router.post("/posterior")
def posterior(req: PosteriorRequest, response: Response) -> dict[str, Any]:
    """MCMC posterior for a registry-model fit (calc.fit_bootstrap.fit_posterior)."""
    run, points = _prepare(req, response)
    if req.num_steps * points > POSTERIOR_SYNC_MAX_WORK:
        raise HTTPException(
            status_code=422,
            detail=f"{req.num_steps} steps on {points} points is too long to run without "
            "a cancel: use /api/fitting/posterior/job")
    try:
        return run(None, None)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/posterior/job")
def posterior_job(req: PosteriorRequest, response: Response) -> dict[str, Any]:
    """The same sampling through the job runner: ``{"job_id"}``; poll
    ``/api/jobs/{id}``, cancel with ``/api/jobs/{id}/cancel``."""
    run, _ = _prepare(req, response)

    def job(progress: ProgressFn, abort: AbortFn) -> Any:
        try:
            return run(progress, abort)
        except PosteriorCancelled as exc:
            raise JobCancelled(str(exc)) from exc

    try:
        return {"job_id": jobs.submit(job, label="Posterior sampling")}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
