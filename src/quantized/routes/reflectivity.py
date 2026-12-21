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

from typing import Annotated, Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.fit_bumps import bumps_available
from quantized.calc.refl_dream import plan_sampling, sample_reflectivity
from quantized.calc.refl_fit import fit_reflectivity
from quantized.calc.refl_graded import MAX_KNOTS, MAX_SLICES, default_slices
from quantized.calc.refl_model import layer_field
from quantized.calc.refl_multistart import MAX_STARTS, multistart_reflectivity
from quantized.calc.refl_strategy import DE_BUDGET_S, fringe_seed_fit, global_search_fit
from quantized.calc.reflectivity import SMEAR_SAMPLES, parratt_refl
from quantized.calc.sld import refl_sld_presets, sld_profile
from quantized.extras_hint import install_hint
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/reflectivity", tags=["reflectivity"])

# A layer row is [thickness Å, SLD_real Å⁻², SLD_imag Å⁻², roughness Å], with
# SLD_imag POSITIVE = absorption (the SLD presets' and sld_formula's
# convention). The golden Parratt engine uses the opposite sign, so the
# routes negate it before calling it — see BUG-029.
Layer = list[float]


def _engine_layers(layers: list[Layer]) -> list[Layer]:
    return [[t, re, -im, sig] for t, re, im, sig in layers]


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


class SldProfileRequest(BaseModel):
    """SLD(z) depth profile from a layer stack (error-function interfaces)."""

    layers: list[Layer] = Field(min_length=2)
    n_points: int = Field(default=500, ge=2, le=20000)
    padding: float = Field(default=50.0, ge=0.0)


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
    r = call_calc(parratt_refl,
        q,
        _engine_layers(req.layers),
        roughness=req.roughness,
        scale=req.scale,
        background=req.background,
        resolution=req.resolution,
    )
    return {"q": to_jsonable(q), "r": to_jsonable(r)}


@router.post("/sld-profile")
def sld_profile_route(req: SldProfileRequest) -> dict[str, Any]:
    """SLD(z) depth profile (error-function interfaces) for the layer stack."""
    _validate_layers(req.layers)
    z, sld = call_calc(sld_profile, req.layers, n_points=req.n_points, padding=req.padding)
    return {"z": to_jsonable(z), "sld": to_jsonable(sld)}


# ── fit to measured data (audit P2.2) ────────────────────────────────────────

# Cost caps. One model evaluation costs ~0.2 us per (point x layer), 21x that
# with resolution smearing (0.45 s for 20k smeared points in 5 layers,
# measured 2026-09-24), and a fit makes ~(n_free + 1) evaluations per TRF
# step. The per-evaluation cap keeps one evaluation near a second; the
# deadline stops any fit at a wall-clock budget and returns its best point.
FIT_MAX_POINTS = 20_000
# 600: a refl1d slab table of ~90 layers is 5 fields a layer (loaded from the fit window).
FIT_MAX_PARAMETERS = 600
FIT_MAX_CHANNELS = 4
FIT_MAX_EVAL_UNITS = 4_000_000  # points x layers x (SMEAR_SAMPLES if smeared), summed
FIT_DEADLINE_S = 30.0
MULTISTART_DEADLINE_S = 120.0  # screening + all starts; starts not begun by then are skipped
FIT_MAX_GRADED = 16  # graded (spline) layers per model; each is `slices` rows
_SMEAR_SAMPLES = SMEAR_SAMPLES

FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]


class ReflFitParameter(BaseModel):
    """One model parameter: ``L{i}.{thickness|sld|isld|roughness|msld}``,
    ``scale``, ``background`` or a per-channel scale/background name."""

    name: str = Field(min_length=1, max_length=64)
    value: FiniteFloat
    vary: bool = False
    min: FiniteFloat | None = None
    max: FiniteFloat | None = None
    tie: str | None = Field(default=None, max_length=64)


class ReflFitChannel(BaseModel):
    """One measured curve. ``dq`` is a per-point 1-sigma resolution unless
    ``dq_is_fwhm``; ``resolution`` is a constant 1-sigma dQ/Q, used instead of
    ``dq`` (never together)."""

    q: list[FiniteFloat] = Field(min_length=2, max_length=FIT_MAX_POINTS)
    r: list[FiniteFloat] = Field(min_length=2, max_length=FIT_MAX_POINTS)
    dr: list[FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_POINTS)
    dq: list[FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_POINTS)
    dq_is_fwhm: bool = False
    resolution: float | None = Field(default=None, ge=0.0, le=0.5, allow_inf_nan=False)
    spin: Literal["+", "-"] | None = None
    q_min: FiniteFloat | None = None
    q_max: FiniteFloat | None = None
    scale: str = Field(default="scale", max_length=64)
    background: str = Field(default="background", max_length=64)
    label: str | None = Field(default=None, max_length=120)


class ReflGradedLayer(BaseModel):
    """A graded (spline) film layer whose knots ``L{layer}.knot{j}.sld`` (and
    optionally ``.isld``) are fit parameters (``calc.refl_graded``).
    ``positions`` are the knots' depths as fractions of the layer thickness
    (default evenly spaced); ``slices`` is the fixed slab count (default ~2 Å
    per slab at the starting thickness)."""

    layer: int = Field(ge=1, le=FIT_MAX_PARAMETERS)
    positions: list[FiniteFloat] | None = Field(default=None, min_length=2, max_length=MAX_KNOTS)
    method: Literal["pchip", "spline", "makima", "linear"] = "pchip"
    slices: int | None = Field(default=None, ge=1, le=MAX_SLICES)


class ReflFitRequest(BaseModel):
    parameters: list[ReflFitParameter] = Field(min_length=1, max_length=FIT_MAX_PARAMETERS)
    channels: list[ReflFitChannel] = Field(min_length=1, max_length=FIT_MAX_CHANNELS)
    weighting: Literal["dr", "log"] = "dr"
    max_nfev: int = Field(default=200, ge=1, le=2000)
    graded: list[ReflGradedLayer] = Field(default_factory=list, max_length=FIT_MAX_GRADED)
    # 1 = the single local fit (the default). More = "try several starting
    # points": the user's start plus seeded, bounded ones (calc.refl_multistart).
    starts: int = Field(default=1, ge=1, le=MAX_STARTS)
    seed: int = Field(default=0, ge=0, le=2**32 - 1)
    # Options (calc.refl_strategy); off for API callers, while the fit window sends the fringe
    # seed by default (owner decision 2026-12-20). Fringe seeding starts the film
    # thickness from the Kiessig fringes; global search is differential evolution
    # with a fixed seed. Job only; not together with several starts or each other.
    seed_from_fringes: bool = False
    global_search: bool = False


def _eval_units(req: ReflFitRequest | ReflDreamRequest) -> int:
    idx = [lf[0] for p in req.parameters if (lf := layer_field(p.name))]
    idx += [g.layer for g in req.graded]
    # A second stack (calc.refl_mixture) costs its own rows on every evaluation.
    second = [lf[0] for p in req.parameters
              if p.name.startswith("B.") and (lf := layer_field(p.name[2:]))]
    mixed = 1 + max(second) if second else 0
    values = {p.name: p.value for p in req.parameters}
    # Each graded layer is `slices` engine rows instead of one.
    layers = 1 + max(idx, default=0) + sum(
        (g.slices or default_slices(values.get(f"L{g.layer}.thickness", 0.0))) - 1
        for g in req.graded
    )
    layers += mixed
    units = 0
    for ch in req.channels:
        smeared = ch.dq is not None or (ch.resolution or 0.0) > 0
        units += len(ch.q) * layers * (_SMEAR_SAMPLES if smeared else 1)
    return units


def _check_units(req: ReflFitRequest | ReflDreamRequest, what: str) -> None:
    units = _eval_units(req)
    if units > FIT_MAX_EVAL_UNITS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"this {what} would cost {units:,} point-layer evaluations per model "
                f"evaluation (limit {FIT_MAX_EVAL_UNITS:,}); narrow the Q window, "
                "use fewer points or layers, or drop resolution smearing"
            ),
        )


def _fit_kwargs(req: ReflFitRequest) -> dict[str, Any]:
    return {
        "weighting": req.weighting,
        "max_nfev": req.max_nfev,
        "deadline_s": FIT_DEADLINE_S,
        "graded": [g.model_dump() for g in req.graded],
    }


@router.post("/fit")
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
    per_iteration = 1 + sum(1 for p in req.parameters if p.vary and not p.tie)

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
                    total_deadline_s=MULTISTART_DEADLINE_S, abort_check=abort_check,
                    on_start=on_start, **kwargs)
            except FitAborted as exc:
                raise JobCancelled(str(exc)) from exc
            return to_jsonable(multi)
        # A queued job, like multistart: it gets the job's budget, not the single fit's 30 s, or a
        # seeded run that hops fringes is cut before its best start finishes.
        job_kwargs = {**kwargs, "deadline_s": MULTISTART_DEADLINE_S}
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


class ReflDreamRequest(BaseModel):
    """A completed fit's parameters and channels (as sent to /fit), the fitted
    values to start the population about, and the sampling budget. ``pop`` is
    chains per free parameter; ``burn`` and the kept length are generations;
    ``seed`` makes the run reproducible."""

    parameters: list[ReflFitParameter] = Field(min_length=1, max_length=FIT_MAX_PARAMETERS)
    channels: list[ReflFitChannel] = Field(min_length=1, max_length=FIT_MAX_CHANNELS)
    weighting: Literal["dr", "log"] = "dr"
    centre: dict[str, FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_PARAMETERS)
    samples: int = Field(default=10_000, ge=100, le=200_000)
    burn: int = Field(default=100, ge=0, le=5_000)
    pop: int = Field(default=10, ge=1, le=20)
    thin: int = Field(default=1, ge=1, le=100)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)
    band_draws: int = Field(default=200, ge=10, le=1_000)
    graded: list[ReflGradedLayer] = Field(default_factory=list, max_length=FIT_MAX_GRADED)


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
    if any(p.name.startswith("B.") or p.name == "mix.fraction" for p in req.parameters):
        raise HTTPException(
            status_code=422,
            detail="the posterior cannot be sampled for a mixture of two stacks yet; "
                   "turn the mixture off to estimate uncertainty")
    if not bumps_available():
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
    }
    plan = call_calc(plan_sampling, params, chans, **kwargs)
    if plan["n_chains"] * units > DREAM_MAX_GENERATION_UNITS:
        raise HTTPException(
            status_code=422,
            detail=(
                f"one generation would cost {plan['n_chains'] * units:,} point-layer "
                f"evaluations ({plan['n_chains']:,} chains x {units:,}; limit "
                f"{DREAM_MAX_GENERATION_UNITS:,}); lower the chains per parameter, the "
                "points or the layers"
            ),
        )
    if plan["n_evaluations"] > DREAM_MAX_EVALUATIONS:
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
            out = sample_reflectivity(
                params, chans, seed=req.seed, deadline_s=DREAM_DEADLINE_S,
                progress_callback=on_fraction, abort_check=abort_check, **kwargs,
            )
        except DreamCancelled as exc:  # gave up waiting for another DREAM run
            raise JobCancelled(str(exc)) from exc
        return to_jsonable(out)

    try:
        return {"job_id": jobs.submit(run_job), "plan": {**plan, "band_draws": band_draws}}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
