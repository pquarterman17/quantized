"""Thin route for the optional bumps fit engine (GOTO #10).

``POST /api/fitting/bumps`` — the fast engines (amoeba / lm / de) run
synchronously and return the fit dict; ``engine='dream'`` submits to the
poll-model job runner (GOTO #9) and returns ``{"job_id": ...}``: poll
``GET /api/jobs/{id}`` for progress and fetch ``GET /api/jobs/{id}/result``
for the same fit dict on completion. All math lives in
``calc.fit_bumps``; the MATLAB-parity engine (``POST /api/fitting/fit``)
remains the default fit path.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_bumps import BUMPS_ENGINES, bumps_available, fit_bumps
from quantized.calc.fit_models import FIT_MODELS
from quantized.extras_hint import install_hint
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._errors import CALC_ERRORS, call_calc
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/fitting", tags=["fitting"])

# DREAM ceilings (BUG-038), far above the SPA's defaults (10,000 / 100 / 10). On a
# 200-point line: ~13,000 samples/s, and 1,000,000 samples grew the process by ~60 MB.
DREAM_MAX_SAMPLES = 2_000_000
DREAM_MAX_BURN = 100_000  # generations
DREAM_MAX_POP = 200  # chains per parameter
# A run makes about burn x chains + samples model evaluations (chains = pop x parameters).
DREAM_MAX_EVALUATIONS = 10_000_000


class BumpsFitRequest(BaseModel):
    model: str
    x: list[float]
    y: list[float]
    dy: list[float] | None = None
    p0: list[float] | None = None
    lower: list[float] | None = None
    upper: list[float] | None = None
    engine: str = "amoeba"
    # dream-only tuning (ignored by the synchronous engines)
    # pop >= 1 also closes bumps' "negative pop = total chains" form.
    samples: int = Field(default=10_000, ge=1, le=DREAM_MAX_SAMPLES)
    burn: int = Field(default=100, ge=0, le=DREAM_MAX_BURN)
    pop: int = Field(default=10, ge=1, le=DREAM_MAX_POP)
    return_samples: bool = False


@router.post("/bumps")
def bumps_fit(req: BumpsFitRequest) -> dict[str, Any]:
    """Fit a registry model with a bumps engine (sync) or queue a DREAM job."""
    if req.model not in FIT_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")
    if req.engine not in BUMPS_ENGINES:
        raise HTTPException(
            status_code=422,
            detail=f"unknown engine: {req.engine} (choose from {', '.join(BUMPS_ENGINES)})",
        )
    if not bumps_available():
        raise HTTPException(
            status_code=422,
            detail=(
                "bumps is not installed - the optional fit engine is unavailable. "
                + install_hint("bumps")
            ),
        )
    try:
        p0 = req.p0 if req.p0 is not None else auto_guess(req.model, req.x, req.y)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    evaluations = req.burn * req.pop * len(p0) + req.samples
    if req.engine == "dream" and evaluations > DREAM_MAX_EVALUATIONS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"this run would make about {evaluations:,} model evaluations "
                f"(limit {DREAM_MAX_EVALUATIONS:,}); lower burn, pop or samples"
            ),
        )
    kwargs: dict[str, Any] = {
        "model": req.model,
        "p0": [float(v) for v in p0],
        "lower": req.lower,
        "upper": req.upper,
        "param_names": list(FIT_MODELS[req.model]["paramNames"]),
        "engine": req.engine,
        "samples": req.samples,
        "burn": req.burn,
        "pop": req.pop,
        "return_samples": req.return_samples,
    }

    if req.engine == "dream":
        # Long-running: submit through the poll-model job runner (GOTO #9).
        def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
            def on_fraction(fraction: float) -> None:
                progress(fraction, "sampling posterior")

            try:
                result = fit_bumps(
                    req.x, req.y, req.dy,
                    progress_callback=on_fraction, abort_check=abort_check, **kwargs,
                )
            except DreamCancelled as exc:  # cancelled while queued behind another DREAM run
                raise JobCancelled(str(exc)) from exc
            return to_jsonable(result)

        try:
            return {"job_id": jobs.submit(
                run_job,
                label="Bumps DREAM fit" if req.engine == "dream" else f"Bumps {req.engine} fit",
            )}
        except JobQueueFullError as exc:
            raise HTTPException(status_code=429, detail=str(exc)) from exc

    result = call_calc(fit_bumps, req.x, req.y, req.dy, **kwargs)
    return to_jsonable(result)  # type: ignore[no-any-return]
