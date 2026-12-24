"""Thin fitting routes: list models, auto-guess, run a bounded NLLS fit.

No algorithms here — the math is in ``calc.fitting``/``calc.fit_models``/
``calc.fit_autoguess``. The model is chosen by name and resolved through the
registry (no eval); the curve_fit ``model_fcn`` is a closure over ``evaluate``.
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException, Response
from numpy.typing import NDArray
from pydantic import BaseModel

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_bootstrap import fit_posterior
from quantized.calc.fit_collapse import flag_pole_collapse
from quantized.calc.fit_equation import (
    EquationSyntaxError,
    check_param_vectors,
    describe_equation,
    equation_model,
    positive_even_params,
    variable_problem,
)
from quantized.calc.fit_equation_init import auto_start
from quantized.calc.fit_findxy import find_x, find_y
from quantized.calc.fit_holds import check_start_rows, check_vector_lengths
from quantized.calc.fit_model_formulas import formula_for
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.calc.fit_peak_range import attach_peak_range_notes
from quantized.calc.fit_scan import scan_models
from quantized.calc.fit_start_fallback import fit_with_start_fallback, flag_stalled_user_start
from quantized.calc.fitting import curve_fit
from quantized.calc.sans_resolution_args import smearing_fields
from quantized.jobs import AbortFn, JobQueueFullError, ProgressFn, jobs
from quantized.routes._datasetrows import XYSource, source_xy, source_xyw
from quantized.routes._errors import CALC_ERRORS, call_calc
from quantized.routes._fit_equation_run import run_equation_fit
from quantized.routes._fit_options import (
    FitOptions,
    open_bounds,
    resolve_weights,
    stats_kwargs,
)
from quantized.routes._fit_resolution import smearing_for
from quantized.routes._fitresults import fit_response
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]

router = APIRouter(prefix="/api/fitting", tags=["fitting"], route_class=OffloopJSONRoute)


class GuessRequest(XYSource):
    # x/y, or a dataset handle + channels + rows (P8, XYSource).
    model: str


class FitRequest(FitOptions, XYSource):
    # Weighting (dy / direct weights), covariance and scale_errors: FitOptions.
    # x/y, or a dataset handle + channels + rows (P4 phase 3): XYSource.
    model: str
    p0: list[float] | None = None
    # null entries = unbounded on that side (JSON cannot carry Infinity).
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None
    fixed: list[bool] | None = None
    calc_errors: bool = True
    # A small-angle model on data with a bound Q uncertainty: its values (one per x), what they
    # are (pinhole: sigma of Q; slit: the length dQl) and the column's name: smeared by it.
    resolution: list[float] | None = None
    resolution_kind: Literal["pinhole", "slit"] = "pinhole"
    resolution_name: str = ""


def _require_model(name: str) -> None:
    if name not in FIT_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {name}")


@router.get("/models")
def list_models() -> dict[str, Any]:
    """Registry of fit models with their parameter names and defaults."""
    models = [
        {
            "name": name,
            "category": spec["category"], "formula": formula_for(name),
            "paramNames": spec["paramNames"], "nParams": spec["nParams"],
            "p0": spec["p0"],
            "lb": spec["lb"],
            "ub": spec["ub"],
            "hold": [i in spec.get("hold", ()) for i in range(spec["nParams"])],
            "note": spec.get("note", ""),
        }
        for name, spec in FIT_MODELS.items()
    ]
    return {"models": to_jsonable(models)}


@router.post("/autoguess")
def autoguess(req: GuessRequest, response: Response) -> dict[str, Any]:
    """Initial-parameter guess for ``model`` given (x, y)."""
    _require_model(req.model)
    x, y = source_xy(req, response)
    p0 = call_calc(auto_guess, req.model, x, y)
    return {"p0": to_jsonable(p0)}


@router.post("/fit")
def fit(req: FitRequest, response: Response) -> dict[str, Any]:
    """Bounded nonlinear least-squares fit of a named model to (x, y)."""
    _require_model(req.model)
    req = req.model_copy(update={"fixed": default_fixed(req.model, req.fixed)})
    x, y, dy_col, w_col = source_xyw(req, response, req.dy_channel, req.weights_channel)

    smear, smeared_fcn = smearing_for(req.model, x, req)

    def model_fcn(
        xx: NDArray[np.float64], pp: NDArray[np.float64]
    ) -> NDArray[np.float64]:
        return smeared_fcn(xx, pp) if smeared_fcn else evaluate(req.model, xx, pp)

    try:
        check_vector_lengths(
            req.model, FIT_MODELS[req.model]["paramNames"],
            p0=req.p0, lower=req.lower, upper=req.upper, fixed=req.fixed,
        )
        auto = req.p0 is None
        p0 = req.p0 if req.p0 is not None else auto_guess(req.model, x, y)
        lower, upper = with_domain_bounds(req.model, req.lower, req.upper)
        # curve_fit would clip a held start into its bounds and still call it
        # held; refuse instead (P2.7 review, shared with /equation/fit).
        check_start_rows(FIT_MODELS[req.model]["paramNames"], p0, req.fixed, lower, upper)
        weights = resolve_weights(req, len(x), dy_col, w_col)

        def run(start: Sequence[float]) -> dict[str, Any]:
            return curve_fit(
                x,
                y,
                model_fcn,
                start,
                lower=lower,
                upper=upper,
                weights=weights,
                fixed=req.fixed,
                calc_errors=req.calc_errors,
                **stats_kwargs(req),
            )

        # An auto-guess is a heuristic: if it fits poorly, also try the
        # catalogue start and keep the lower residual (calc.fit_start_fallback).
        # Held parameters keep the start they were checked against, so skip then.
        if auto and not (req.fixed and any(req.fixed)):
            result = fit_with_start_fallback(
                run, p0, FIT_MODELS[req.model]["p0"], x, y, weighted=weights is not None
            )
        elif auto:
            result = run(p0)  # held parameters keep the start they were checked against
        else:
            # The user's own start stands, but a fit that stalled on it is not
            # presented as converged (calc.fit_start_fallback). A held parameter
            # keeps the user's value in every alternative start, so the
            # comparison is between fits of the same problem.
            held = list(req.fixed or [])

            def keep_held(start: Sequence[float]) -> list[float]:
                return [float(p0[j]) if j < len(held) and held[j] else float(v)
                        for j, v in enumerate(start)]

            result = flag_stalled_user_start(
                lambda start: run(keep_held(start)), run(p0),
                lambda: keep_held(auto_guess(req.model, x, y)),
                keep_held(FIT_MODELS[req.model]["p0"]), x, y, weighted=weights is not None,
            )
        if not (req.fixed and any(req.fixed)):
            # A fit that ended with its poles on top of each other is not converged.
            result = flag_pole_collapse(req.model, result, x, y)
        # A peak fitted where the data are not: a note beside the result, never a failure.
        result = attach_peak_range_notes(req.model, result, x)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    out = fit_response(result, (x, y), weights, req.return_residuals, req.display_points)
    # What each value in `params` is called.
    out["paramNames"] = list(FIT_MODELS[req.model]["paramNames"])
    out["statsVersion"] = req.stats_version
    out.update(smearing_fields(req.model, smear))  # a small-angle fit says if it was smeared
    return out


# ── Custom equation models (GOTO #1) ────────────────────────────────────────
# The equation text is the model; calc.fit_equation parses it with the no-eval
# RPN interpreter (the ONLY equation-evaluation path) and the fit runs through
# the same curve_fit engine as registry models, so the result shape (params/
# errors/R2/chiSqRed/RMSE/AIC/yFit) is identical.


class EquationValidateRequest(BaseModel):
    equation: str


class EquationFitRequest(FitOptions, XYSource):
    # Weighting (dy / direct weights), covariance and scale_errors: FitOptions.
    # x/y, or a dataset handle + channels + rows (P8): XYSource.
    equation: str
    # Starting values. A null ENTRY is derived from the data
    # (calc.fit_equation_init.auto_start). The list OMITTED keeps its
    # historical meaning, 1.0 per parameter, so an equation-only call
    # recorded before auto starts existed replays exactly as it ran.
    guesses: list[float | None] | None = None
    # Bounds may hold null entries = unbounded on that side (JSON cannot
    # carry Infinity); mapped to -inf/+inf before curve_fit.
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None
    fixed: list[bool] | None = None
    calc_errors: bool = True


class EquationValidateResponse(BaseModel):
    """Live-validation shape (always HTTP 200). On success: the fit
    parameters plus the before-run summary (independent variable, whether it
    is used, the recognised functions/constants). On failure: ``error``, plus
    for a syntax error the ``[errorStart, errorEnd)`` span it is about (code
    points of the submitted text) so the editor can mark it inline."""

    ok: bool
    params: list[str]
    variable: str | None = None
    usesX: bool | None = None  # camelCase wire names, like paramNames
    functions: list[str] | None = None
    constants: list[str] | None = None
    error: str | None = None
    errorStart: int | None = None
    errorEnd: int | None = None


@router.post(
    "/equation/validate",
    response_model=EquationValidateResponse,
    response_model_exclude_none=True,
)
def equation_validate(req: EquationValidateRequest) -> EquationValidateResponse:
    """Validate a custom fit equation; 200 with ok/params[]/error (live UI)."""
    try:
        info = describe_equation(req.equation)
    except EquationSyntaxError as exc:
        # Same curated, ASCII-only parser text as below, plus its span.
        # NOTE(codeql py/stack-trace-exposure) -- see the note below.
        return EquationValidateResponse(
            ok=False, params=[], error=str(exc), errorStart=exc.start, errorEnd=exc.end
        )
    except (ValueError, ArithmeticError, IndexError) as exc:
        # Telling the user WHY their equation is rejected ("unknown function
        # 'expp'", "unbalanced parenthesis") is the whole point of a validate
        # endpoint -- an opaque "invalid" here would make the live editor
        # useless. The text is `equation_model`'s own curated ValueError, not a
        # traceback: no frames, no file paths, no interpreter state. See the
        # note on stack-trace exposure in SECURITY.md.
        # NOTE(codeql py/stack-trace-exposure)
        return EquationValidateResponse(ok=False, params=[], error=str(exc))
    problem = variable_problem(info.uses_x, info.params)
    if problem:
        return EquationValidateResponse(ok=False, params=info.params, error=problem)
    return EquationValidateResponse(
        ok=True,
        params=info.params,
        variable="x",
        usesX=info.uses_x,
        functions=info.functions,
        constants=info.constants,
    )


@router.post("/equation/fit")
def equation_fit(req: EquationFitRequest, response: Response) -> dict[str, Any]:
    """Fit a custom equation model to (x, y); same result shape as /fit."""
    x, y, dy_col, w_col = source_xyw(req, response, req.dy_channel, req.weights_channel)
    try:
        fcn, names = equation_model(req.equation)
        if not names:
            raise ValueError("equation has no free parameters to fit")
        lower, upper = open_bounds(req.lower, -math.inf), open_bounds(req.upper, math.inf)
        given = req.guesses if req.guesses is not None else [1.0] * len(names)
        # A blank start is checked as the legacy neutral 1.0: that is what a
        # HELD blank is held at (auto_start only fills blanks it may fit).
        check_param_vectors(names, [1.0 if g is None else g for g in given], req.fixed,
                            lower, upper)
        p0 = auto_start(fcn, names, x, y, given=given, lower=lower, upper=upper,
                        fixed=req.fixed)
        weights = resolve_weights(req, len(x), dy_col, w_col)

        result = run_equation_fit(req, fcn, names, x, y, p0, given, lower, upper, weights)
        # A free parameter the model is even in (a width) is reported positive.
        positive_even_params(fcn, x, result, lower, upper, req.fixed)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    out = fit_response(result, (x, y), weights, req.return_residuals, req.display_points)
    out["paramNames"] = names
    out["p0"] = p0  # the starts actually used (auto-derived where blank)
    out["statsVersion"] = req.stats_version
    return out


# ── AICc model quick-scan (GOTO #6) ─────────────────────────────────────────


class ScanEquationCandidate(BaseModel):
    name: str
    equation: str
    guesses: list[float] | None = None


class ScanRequest(BaseModel):
    x: list[float]
    y: list[float]
    # Optional per-point 1-sigma errors -> fit weights 1/dy^2.
    dy: list[float] | None = None
    # None -> the default candidate set: registry models with nParams < n/3,
    # minus the slow Origin built-ins (calc.fit_scan.default_candidates).
    models: list[str] | None = None
    # Saved custom equation models ride along as extra candidates.
    equations: list[ScanEquationCandidate] | None = None


@router.post("/scan")
def scan(req: ScanRequest) -> dict[str, Any]:
    """Fit all candidate models and rank by AICc (calc.fit_scan.scan_models).

    Per-candidate failures come back as error entries in ``results`` — only
    invalid scan INPUT (length mismatch, bad dy, too few points) is a 422.
    """
    try:
        result = scan_models(
            req.x,
            req.y,
            dy=req.dy,
            models=req.models,
            equations=(
                [e.model_dump() for e in req.equations] if req.equations is not None else None
            ),
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    # A scan deliberately fits implausible candidates and reports each failure
    # as a per-candidate `error` string (calc/fit_scan._run_candidate) so the
    # ranking table can show why a model ranked last. Curated diagnostics, not
    # tracebacks -- see SECURITY.md.
    # NOTE(codeql py/stack-trace-exposure): reviewed, by design -- SECURITY.md.
    return to_jsonable(result)  # type: ignore[no-any-return]


@router.post("/scan/job")
def scan_job(req: ScanRequest) -> dict[str, Any]:
    """Queue the AICc scan through the poll-model job runner (GOTO #9).

    Same candidate math and result shape as ``POST /api/fitting/scan``
    (``calc.fit_scan.scan_models`` — the sync route stays as-is for any other
    caller) but returns ``{"job_id": ...}`` at once. Poll
    ``GET /api/jobs/{id}`` for progress ("Scanning i/n: name") and
    ``GET /api/jobs/{id}/result`` for the completed
    ``{"n", "nCandidates", "results"}`` payload once ``status == "done"``.
    Cancellation (``POST /api/jobs/{id}/cancel``) is cooperative between
    candidates: a cancel mid-scan ends the job ``cancelled`` with no partial
    result, same contract as the DREAM job in ``routes/fitting_bumps.py``.
    Invalid scan input (length mismatch, too few points, bad ``dy``) surfaces
    as a job ``error`` on poll rather than an immediate 422 — the job queue
    has no synchronous response to attach one to.
    """
    equations = (
        [e.model_dump() for e in req.equations] if req.equations is not None else None
    )

    def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
        result = scan_models(
            req.x,
            req.y,
            dy=req.dy,
            models=req.models,
            equations=equations,
            progress_callback=progress,
            abort_check=abort_check,
        )
        return to_jsonable(result)

    try:
        return {"job_id": jobs.submit(run_job)}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc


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
    _require_model(req.model)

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


# ── Find X from Y / Y from X on a fitted curve (MAIN #15) ──────────────────
# Inverse-evaluates a fit result the UI already holds (model/equation name +
# fitted params) -- no re-fit involved. Accepts EITHER a registry ``model``
# name or a saved custom ``equation`` string (mutually exclusive): both
# resolve to the same ``fcn(x, p) -> y`` shape (calc.fit_models.evaluate /
# calc.fit_equation.equation_model), so custom-equation fits get find-X/Y
# for free, not just registry models.


class FindXYRequest(BaseModel):
    model: str | None = None
    equation: str | None = None
    params: list[float]
    x_min: float
    x_max: float
    # Exactly one of x (find Y) / y (find X, all crossings) must be set.
    x: float | None = None
    y: float | None = None
    grid_points: int = 2000


@router.post("/find-xy")
def find_xy(req: FindXYRequest) -> dict[str, Any]:
    """Find Y at a given X, or every X where the fitted curve equals a given Y.

    ``x`` set -> ``{"y": <float | null>}`` (a single evaluation).
    ``y`` set -> ``{"x": [<float>, ...]}`` (every crossing within
    ``[x_min, x_max]``; an empty list is a valid "no crossing" answer, not
    an error).
    """
    if (req.model is None) == (req.equation is None):
        raise HTTPException(
            status_code=422, detail="specify exactly one of model or equation"
        )
    if (req.x is None) == (req.y is None):
        raise HTTPException(
            status_code=422, detail="specify exactly one of x (find Y) or y (find X)"
        )
    if req.x_max <= req.x_min:
        raise HTTPException(status_code=422, detail="x_max must be greater than x_min")

    fcn: ModelFn
    if req.model is not None:
        model_name = req.model
        _require_model(model_name)

        def fcn(xa: NDArray[np.float64], pp: NDArray[np.float64]) -> NDArray[np.float64]:
            return evaluate(model_name, xa, pp)
    else:
        equation = req.equation
        assert equation is not None  # narrowed by the "exactly one" check above
        fcn, names = call_calc(equation_model, equation)
        if len(req.params) != len(names):
            raise HTTPException(
                status_code=422,
                detail=f"expected {len(names)} params for this equation, got {len(req.params)}",
            )

    try:
        if req.x is not None:
            return {"y": to_jsonable(find_y(fcn, req.params, req.x))}
        assert req.y is not None  # narrowed by the "exactly one" check above
        xs = find_x(fcn, req.params, req.y, req.x_min, req.x_max, grid_points=req.grid_points)
        return {"x": to_jsonable(xs)}
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
