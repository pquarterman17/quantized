"""Thin specular-reflectivity routes.

Wraps the finished W3 calc helpers (``calc.reflectivity.parratt_refl`` — golden vs
MATLAB parrattRefl — and ``calc.sld`` SLD profile / presets). The route builds the
Q grid, validates the layer stack, calls the pure functions, and serializes. No
physics here; the recursion + Névot-Croce roughness live in ``calc/``.

Fitting (audit P2.2): ``/fit`` runs ``calc.refl_fit`` synchronously under a
deadline; ``/dream`` queues ``calc.refl_dream``'s posterior sampling on the
poll-model job runner (``quantized.jobs``, polled via ``/api/jobs``), the same
transport the bumps DREAM engine uses. Both take ``graded`` layers, whose
spline knots are fit parameters (``calc.refl_graded``).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.fit_bumps import bumps_available
from quantized.calc.refl_dream import plan_sampling, sample_reflectivity
from quantized.calc.refl_fit import check_model, fit_reflectivity
from quantized.calc.refl_multistart import multistart_reflectivity
from quantized.calc.refl_period import expand_rows, reflect_rows
from quantized.calc.refl_posterior_is import sample_reflectivity_importance
from quantized.calc.refl_posterior_nuts import sample_reflectivity_nuts
from quantized.calc.refl_profile_grid import profile_points
from quantized.calc.refl_repeat import (
    MAX_BLOCKS,
    MAX_COUNT,
    RepeatBlock,
    engine_row_count,
    raw_blocks,
)
from quantized.calc.refl_strategy import DE_BUDGET_S, fringe_seed_fit, global_search_fit
from quantized.calc.sld import refl_sld_presets
from quantized.calc.sld_substrate import sld_profile_substrate
from quantized.extras_hint import install_hint
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable
from quantized.routes.reflectivity_cost import check_units, eval_units, job_deadline
from quantized.routes.reflectivity_models import (
    ReflDreamRequest,
    ReflFitRequest,
    ReflFitResponse,
)

router = APIRouter(prefix="/api/reflectivity", tags=["reflectivity"])

# A layer row is [thickness Å, SLD_real Å⁻², SLD_imag Å⁻², roughness Å], with
# SLD_imag POSITIVE = absorption (the SLD presets' and sld_formula's
# convention). The golden Parratt engine uses the opposite sign, so the
# routes negate it before calling it — see BUG-029.
Layer = list[float]
PROFILE_MAX_ROWS = 5_000


def _engine_layers(layers: list[Layer]) -> list[Layer]:
    return [[t, re, -im, sig] for t, re, im, sig in layers]


class SimRepeat(BaseModel):
    """A repeat block of a plain layer array (``calc.refl_repeat``): rows ``first..last``
    (film rows, never the first or last) written ``count`` times. ``top_roughness`` replaces the
    roughness above the block's first row at the very top of the block (default: that row's own
    roughness, which is also the roughness between periods)."""

    first: int = Field(ge=0)
    last: int = Field(ge=0)
    count: int = Field(ge=1, le=MAX_COUNT)
    top_roughness: float | None = Field(default=None, ge=0.0, allow_inf_nan=False)
    # Optional drift from the block's first period to its last (``calc.refl_drift``); 0 = none.
    thickness_drift: float = Field(default=0.0, gt=-2.0, lt=2.0, allow_inf_nan=False)
    roughness_drift: float = Field(default=0.0, ge=-1000.0, le=1000.0, allow_inf_nan=False)


class SimulateRequest(BaseModel):
    """Simulate R(Q) from a layer stack over a linear Q grid."""

    layers: list[Layer] = Field(min_length=2)
    q_min: float = Field(default=0.005, gt=0.0)
    q_max: float = Field(default=0.25, gt=0.0)
    n_points: int = Field(default=400, ge=2, le=20000)
    roughness: bool = True
    scale: float = 1.0
    background: float = 0.0
    resolution: float | None = None  # dQ/Q (constant relative resolution)
    repeats: list[SimRepeat] = Field(default_factory=list, max_length=MAX_BLOCKS)


class SldProfileRequest(BaseModel):
    """SLD(z) depth profile from a layer stack (error-function interfaces)."""

    layers: list[Layer] = Field(min_length=2)
    n_points: int = Field(default=500, ge=2, le=20000)
    padding: float = Field(default=50.0, ge=0.0)
    repeats: list[SimRepeat] = Field(default_factory=list, max_length=MAX_BLOCKS)


def _validate_layers(layers: list[Layer]) -> None:
    if any(len(row) != 4 for row in layers):
        raise HTTPException(
            status_code=422,
            detail="each layer must be [thickness, sld_real, sld_imag, roughness]",
        )


@router.get("/presets")
def get_presets() -> dict[str, Any]:
    """Material SLD presets (name/formula/sldX/sldN/sldImag/density)."""
    return {"presets": to_jsonable(refl_sld_presets())}


@router.post("/simulate")
def simulate(req: SimulateRequest) -> dict[str, Any]:
    """Specular reflectivity R(Q) for the layer stack over [q_min, q_max]."""
    _validate_layers(req.layers)
    if req.q_max <= req.q_min:
        raise HTTPException(status_code=422, detail="q_max must exceed q_min")
    q = np.linspace(req.q_min, req.q_max, req.n_points)
    blocks = call_calc(raw_blocks, [r.model_dump() for r in req.repeats], len(req.layers))
    rows = _engine_layers(req.layers)
    r = call_calc(reflect_rows,
        q,
        rows,
        blocks,
        roughness=req.roughness,
        scale=req.scale,
        background=req.background,
        resolution=req.resolution,
    )
    return {"q": to_jsonable(q), "r": to_jsonable(r)}


@router.post("/sld-profile")
def sld_profile_route(req: SldProfileRequest) -> dict[str, Any]:
    """SLD against the distance from the substrate surface (error-function interfaces)."""
    _validate_layers(req.layers)
    layers: Any = req.layers
    n_points = req.n_points
    if req.repeats:
        blocks = call_calc(raw_blocks, [r.model_dump() for r in req.repeats], len(layers))
        rows_out = engine_row_count(
            [1] * len(layers), [RepeatBlock(a, b, n) for a, b, n, _ in blocks])
        if rows_out > PROFILE_MAX_ROWS:
            raise HTTPException(
                status_code=422,
                detail=f"the repeats write the stack out as {rows_out:,} rows; the depth profile "
                       f"takes at most {PROFILE_MAX_ROWS:,}: lower a repeat count")
        layers = call_calc(expand_rows, layers, blocks)
        # A short period needs a finer depth grid (calc.refl_profile_grid).
        n_points = profile_points([layers], n_points, padding=req.padding)
    z, sld = call_calc(sld_profile_substrate, layers, n_points=n_points, padding=req.padding)
    return {"z": to_jsonable(z), "sld": to_jsonable(sld)}


# ── fit to measured data (audit P2.2) ────────────────────────────────────────

FIT_DEADLINE_S = 30.0
MULTISTART_DEADLINE_S = 120.0  # screening + all starts; starts not begun by then are skipped
# What one evaluation costs and its cap live in routes/reflectivity_cost.
_check_units = check_units
_eval_units = eval_units


def _fit_kwargs(req: ReflFitRequest) -> dict[str, Any]:
    return {
        "weighting": req.weighting,
        "max_nfev": req.max_nfev,
        "deadline_s": FIT_DEADLINE_S,
        "graded": [g.model_dump() for g in req.graded],
        "repeats": [r.model_dump() for r in req.repeats],
    }


@router.post("/fit", response_model=ReflFitResponse, response_model_exclude_unset=True)
def fit_route(req: ReflFitRequest) -> dict[str, Any]:
    """Fit the layer model to one or more measured reflectivity curves."""
    _check_units(req, "fit")
    if req.starts > 1 or req.seed_from_fringes or req.global_search:
        raise HTTPException(status_code=422,
                            detail="several starting points, fringe seeding and global search "
                                   "run as a job: use /fit/job")
    out = call_calc(
        fit_reflectivity,
        [p.model_dump() for p in req.parameters],
        [c.model_dump() for c in req.channels],
        **_fit_kwargs(req),
    )
    result: dict[str, Any] = to_jsonable(out)
    return result


@router.post("/fit/job")
def fit_job_route(req: ReflFitRequest) -> dict[str, Any]:
    """The same fit as ``/fit``, queued on the job runner; returns ``{job_id}``.

    Poll ``GET /api/jobs/{id}``; ``GET /api/jobs/{id}/result`` is exactly
    ``/fit``'s body. Cancel (``POST /api/jobs/{id}/cancel``) stops the solve at
    its next model evaluation and stores no result. The fraction is an
    ESTIMATE: TRF iterations (evaluations / (free parameters + 1), a Jacobian
    costs one per free parameter) over ``max_nfev``, held below 1 until the
    fit returns; most fits converge well before the cap. A request ``/fit``
    would refuse for size is a 422 here too; one the optimiser refuses
    (too few points, ...) ends the job as an error with ``/fit``'s message.
    """
    _check_units(req, "fit")
    if req.seed_from_fringes + req.global_search + (req.starts > 1) > 1:
        raise HTTPException(status_code=422,
                            detail="choose one of: several starting points, fringe seeding, "
                                   "global search")
    params = [p.model_dump() for p in req.parameters]
    chans = [c.model_dump() for c in req.channels]
    kwargs = _fit_kwargs(req)
    # A job may take longer than the synchronous route's 30 s: its budget grows with the work.
    kwargs["deadline_s"] = job_deadline(req, FIT_DEADLINE_S)
    multistart_s = job_deadline(req, MULTISTART_DEADLINE_S)
    # A model the fit would refuse (a bad expression, a loop, a sample without data) is a 422
    # here, not a job that ends in an error.
    call_calc(check_model, params, chans, kwargs["graded"], kwargs["repeats"])
    per_iteration = 1 + sum(1 for p in req.parameters if p.vary and not p.tie and not p.expr)

    def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
        def on_evaluation(n: int) -> None:  # raises JobCancelled after a cancel
            iteration = n // per_iteration
            progress(min(0.95, iteration / req.max_nfev),
                     f"iteration {iteration} of at most {req.max_nfev}")

        if req.starts > 1:
            def on_start(k: int, n: int) -> None:
                progress(0.05 + 0.9 * k / n, f"starting point {k + 1} of {n}")

            progress(0.02, "screening starting points")
            try:
                multi = multistart_reflectivity(
                    params, chans, starts=req.starts, seed=req.seed,
                    total_deadline_s=multistart_s, abort_check=abort_check,
                    on_start=on_start, **kwargs)
            except FitAborted as exc:
                raise JobCancelled(str(exc)) from exc
            return to_jsonable(multi)
        # A queued job, like multistart: it gets the job's budget, not the single fit's 30 s, or a
        # seeded run that hops fringes is cut before its best start finishes.
        job_kwargs = {**kwargs, "deadline_s": multistart_s}
        try:
            if req.seed_from_fringes:
                progress(0.02, "reading the film thickness from the fringes")
                return to_jsonable(fringe_seed_fit(
                    params, chans, abort_check=abort_check, on_evaluation=on_evaluation,
                    **job_kwargs))
            if req.global_search:
                return to_jsonable(global_search_fit(
                    params, chans, budget_s=DE_BUDGET_S, abort_check=abort_check,
                    on_evaluation=on_evaluation, progress=lambda f: progress(f, "global search"),
                    **job_kwargs))
        except FitAborted as exc:
            raise JobCancelled(str(exc)) from exc
        out = fit_reflectivity(params, chans, on_evaluation=on_evaluation, **kwargs)
        return to_jsonable(out)

    try:
        return {"job_id": jobs.submit(run_job, interactive=True)}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc


# ── posterior sampling: DREAM through the job queue (audit P2.2) ─────────────

# A run makes ~(burn + samples/chains) x chains model evaluations, each costing
# what a /fit evaluation costs (so /fit's per-evaluation cap applies). Three
# more bounds:
# * the total evaluations (DREAM_MAX_EVALUATIONS);
# * one GENERATION's cost, chains x eval-units (DREAM_MAX_GENERATION_UNITS):
#   measured 2026-09-24 at 72-92 ns per unit here (a 4M-unit evaluation took
#   0.44 s, ~110 ns, on a slower machine), so a generation stays under ~5 s.
#   The bands cost band_draws x eval-units and are clamped to the same budget
#   (never below 10 draws: units <= 4M leaves at least 10);
# * the deadline, which the sampler checks before EVERY model evaluation (not
#   per generation), so a run stops within one evaluation of it and returns a
#   partial, flagged posterior - or fails, if not one generation past the
#   start population had completed. The bands follow, outside it.
# At 3.7 ms per evaluation (the 500-point smeared XRR fixture) the evaluation
# cap is ~15 min of work; the deadline cuts it at 5.
DREAM_MAX_EVALUATIONS = 250_000
DREAM_MAX_GENERATION_UNITS = 40_000_000
DREAM_DEADLINE_S = 300.0



@router.post("/dream")
def dream_route(req: ReflDreamRequest) -> dict[str, Any]:
    """Queue a DREAM posterior for a fit; returns ``{job_id, plan}``.

    Poll ``GET /api/jobs/{id}``; ``GET /api/jobs/{id}/result`` is
    ``calc.refl_dream.sample_reflectivity``'s dict. A request the sampler would
    refuse, or one over the limits above, is a 422 here, before anything is
    queued. ``plan`` carries the sizes, including the band draws after the
    clamp.
    """
    _check_units(req, "run")
    if req.method == "dream" and not bumps_available():
        raise HTTPException(
            status_code=422,
            detail=(
                "bumps is not installed - DREAM sampling is unavailable. " + install_hint("bumps")
            ),
        )
    params = [p.model_dump() for p in req.parameters]
    chans = [c.model_dump() for c in req.channels]
    units = max(1, _eval_units(req))
    band_draws = min(req.band_draws, max(10, DREAM_MAX_GENERATION_UNITS // units))
    kwargs: dict[str, Any] = {
        "centre": req.centre, "weighting": req.weighting, "samples": req.samples,
        "burn": req.burn, "pop": req.pop, "thin": req.thin, "band_draws": band_draws,
        "graded": [g.model_dump() for g in req.graded],
        "repeats": [r.model_dump() for r in req.repeats],
    }
    plan: dict[str, Any] = call_calc(plan_sampling, params, chans, **kwargs)
    nuts = req.method == "nuts"
    dream = req.method == "dream"
    if req.method == "importance":  # at most ``samples`` model evaluations; no chains
        plan = {"method": "importance", "n_free": plan["n_free"], "n_chains": 1,
                "n_generations": 1, "n_evaluations": req.samples}
    elif nuts:
        plan = {"method": "nuts", "n_free": plan["n_free"], "n_chains": req.chains,
                "n_generations": req.warmup + -(-req.samples // req.chains),
                "n_evaluations": 0}
    if dream and plan["n_chains"] * units > DREAM_MAX_GENERATION_UNITS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"one generation would cost {plan['n_chains'] * units:,} point-layer "
                f"evaluations ({plan['n_chains']:,} chains x {units:,}; limit "
                f"{DREAM_MAX_GENERATION_UNITS:,}); lower the chains per parameter, the "
                "points or the layers"
            ),
        )
    if dream and plan["n_evaluations"] > DREAM_MAX_EVALUATIONS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"this run would make up to {plan['n_evaluations']:,} model evaluations "
                f"(limit {DREAM_MAX_EVALUATIONS:,}); lower samples, burn-in or chains"
            ),
        )

    def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
        def on_fraction(fraction: float) -> None:
            progress(fraction, "sampling posterior" if fraction < 0.95 else "computing bands")

        try:
            if req.method == "importance":
                out = sample_reflectivity_importance(
                    params, chans, centre=req.centre, weighting=req.weighting,
                    samples=max(500, req.samples), seed=req.seed, deadline_s=DREAM_DEADLINE_S,
                    band_draws=band_draws, progress_callback=on_fraction,
                    abort_check=abort_check, graded=kwargs["graded"],
                    repeats=kwargs["repeats"], expect_chi2=req.expect_chi2,
                    dream={"samples": req.samples, "burn": req.burn, "pop": req.pop,
                           "thin": req.thin})
            elif nuts:
                out = sample_reflectivity_nuts(
                    params, chans, centre=req.centre, weighting=req.weighting,
                    chains=req.chains, warmup=req.warmup,
                    draws=max(20, -(-req.samples // req.chains)), seed=req.seed,
                    deadline_s=DREAM_DEADLINE_S, band_draws=band_draws,
                    progress_callback=on_fraction, abort_check=abort_check,
                    graded=kwargs["graded"], repeats=kwargs["repeats"],
                    expect_chi2=req.expect_chi2,
                    dream={"samples": req.samples, "burn": req.burn, "pop": req.pop,
                           "thin": req.thin, "deadline_s": DREAM_DEADLINE_S})
            else:
                out = sample_reflectivity(
                    params, chans, seed=req.seed, deadline_s=DREAM_DEADLINE_S,
                    progress_callback=on_fraction, abort_check=abort_check,
                    expect_chi2=req.expect_chi2, **kwargs,
                )
        except DreamCancelled as exc:  # gave up waiting for another DREAM run
            raise JobCancelled(str(exc)) from exc
        return to_jsonable(out)

    try:
        return {"job_id": jobs.submit(run_job), "plan": {**plan, "band_draws": band_draws}}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
