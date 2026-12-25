"""Thin routes for global (shared-parameter) curve fitting.

``POST /api/fitting/global`` fits one model to several datasets at once with
``calc.global_curve_fit`` (port of MATLAB ``fitting.globalCurveFit``): each
``constraints`` entry names a parameter and the datasets (0-based) that share
one value of it; every other parameter is free per dataset. The model is a
registry name or a custom equation (the no-eval parser), exactly one of the
two. ``POST /api/fitting/global/job`` runs the same fit through the poll-model
job runner and answers ``{"job_id"}``: Nelder-Mead over every dataset's free
parameters can take seconds to minutes, so the UI uses the job route and can
cancel it (``POST /api/jobs/{id}/cancel``).

Unlike ``/scan/job``, input is validated BEFORE the job is queued, so a bad
request is a 422 on either route rather than a job that fails on first poll.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from numpy.typing import NDArray
from pydantic import BaseModel, Field

from quantized.calc.dataset_compare import compare_datasets
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_equation import equation_model
from quantized.calc.fit_equation_init import auto_start
from quantized.calc.fit_guess_sans import SANS_MODELS
from quantized.calc.fit_holds import check_collapsed_bounds, check_held_starts
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.calc.fit_peak_range_paths import global_peak_notes
from quantized.calc.fitting import weights_from_dy
from quantized.calc.global_curve_fit import (
    GlobalFitCancelled,
    global_curve_fit,
    held_slots,
    share_groups,
    slot_layout,
)
from quantized.calc.global_multi_model import (
    MemberModel,
    joint_statistics,
    union_names,
    validate_constraints,
)
from quantized.calc.sans_resolution_args import smearing_fields
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._errors import CALC_ERRORS
from quantized.routes._fit_resolution import smearing_for
from quantized.routes._global_members import resolve_member
from quantized.routes._global_scale import absolute_sigma
from quantized.routes._global_stalled import (
    fit_members,
    flag_compare,
    flag_members,
    flag_single,
)
from quantized.routes._global_starts import check_held_shared_starts, held_rows, resolve_start_rows
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable

ModelFn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]

router = APIRouter(prefix="/api/fitting", tags=["fitting"], route_class=OffloopJSONRoute)


class GlobalSeries(BaseModel):
    """One dataset of a global fit: its (x, y) pairs and optional 1-sigma dy."""

    x: list[float]
    y: list[float]
    dy: list[float] | None = None
    # A small-angle model: this dataset's resolution (see routes/_fit_resolution).
    resolution: list[float] | None = None
    resolution_kind: Literal["pinhole", "slit"] = "pinhole"
    resolution_name: str = ""


class ShareGroup(BaseModel):
    """Parameter ``param_name`` takes ONE value across these datasets (0-based)."""

    param_name: str
    datasets: list[int]


class DatasetModelSpec(BaseModel):
    """One dataset's own model (multi-output fits). Start, bounds and holds are in
    the order of THIS model's parameters; a null start is auto-guessed from the data."""

    model: str | None = None
    equation: str | None = None
    p0: list[float | None] | None = None
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None
    fixed: list[bool] | None = None


class GlobalFitRequest(BaseModel):
    model: str | None = None
    equation: str | None = None
    # Multi-output models: one model per dataset (same length as ``datasets``),
    # instead of model / equation / p0 / lower / upper / fixed. A parameter is
    # shared only when ``constraints`` names it; the same name in two models is
    # otherwise two independent parameters.
    dataset_models: list[DatasetModelSpec] | None = None
    datasets: list[GlobalSeries]
    constraints: list[ShareGroup] = []
    # One start vector (broadcast to every dataset) or one per dataset.
    # Omitted -> auto-guessed per dataset (registry) / derived from each
    # dataset's data (equation: calc.fit_equation_init.auto_start). A null
    # entry is automatic for that parameter alone (routes/_global_starts).
    p0: list[list[float | None]] | list[float | None] | None = None
    # Bounds apply to every dataset; null = unbounded on that side.
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None
    # Held (fixed) parameters: one flag vector (every dataset) or one per
    # dataset. A shared parameter is held in all of its datasets or none.
    fixed: list[list[bool]] | list[bool] | None = None
    # Parameter errors: "jtj" (Origin / scipy, default) or "hessian" (MATLAB).
    covariance: Literal["jtj", "hessian"] = "jtj"
    max_iter: int = Field(default=20000, ge=1, le=200_000)
    # Origin's "Scale Error with sqrt(Reduced Chi-Sqr)" for a series weighted by
    # ``dy``: off = absolute 1-sigma errors (scipy absolute_sigma=True). Ignored
    # when no series has ``dy`` (an unweighted fit is always scaled).
    scale_errors: bool = True


@dataclass
class _Problem:
    members: list[MemberModel] | None
    fcn: ModelFn
    names: list[str]
    series: list[tuple[list[float], list[float]]]
    constraints: list[dict[str, Any]]
    p0: list[list[float]]
    lower: list[float] | None
    upper: list[float] | None
    weights: list[Any] | None
    fixed: list[list[bool]] | list[bool] | None
    covariance: str
    max_iter: int
    fcns: list[ModelFn] | None = None  # one smeared model function per dataset (small-angle fits)
    smears: list[Any] | None = None  # each dataset's Resolution (or None)
    model: str | None = None  # the registry name (None: equation or per-dataset models)
    typed_start: bool = False  # the caller supplied p0 (not derived from the data)
    specs: list[Any] | None = None  # per-dataset model specs (dataset_models requests)
    scale_errors: bool = True


def _bounds(v: list[float | None] | None, fill: float, n: int, side: str) -> list[float] | None:
    if v is None:
        return None
    if len(v) != n:
        raise ValueError(f"{side} must have {n} values (one per parameter), got {len(v)}")
    return [fill if b is None else float(b) for b in v]


def _prepare(req: GlobalFitRequest) -> _Problem:
    """Validate the request and resolve the model -> a calc-ready problem."""
    if req.dataset_models is not None:
        return _prepare_multi(req)
    if (req.model is None) == (req.equation is None):
        raise ValueError("specify exactly one of model or equation")
    if not req.datasets:
        raise ValueError("need at least one dataset")
    for i, s in enumerate(req.datasets):
        if len(s.x) != len(s.y):
            raise ValueError(f"dataset {i}: x and y must be the same length")
        if not s.x:
            raise ValueError(f"dataset {i} has no points")

    fcn: ModelFn
    if req.model is not None:
        model_name = req.model
        if model_name not in FIT_MODELS:
            raise ValueError(f"unknown model: {model_name}")

        def fcn(xx: NDArray[np.float64], pp: NDArray[np.float64]) -> NDArray[np.float64]:
            # `evaluate` resolves at call time (tests gate it to force a cancel).
            return evaluate(model_name, xx, pp)

        names = [str(n) for n in FIT_MODELS[model_name]["paramNames"]]
        pairs = [smearing_for(model_name, s.x, s) for s in req.datasets]
        smears = [p[0] for p in pairs]
        fcns = [p[1] or fcn for p in pairs] if any(smears) else None
    else:
        if any(s.resolution is not None for s in req.datasets):
            raise ValueError("only the small-angle models are smeared by a resolution")
        smears, fcns = None, None
        assert req.equation is not None  # narrowed by the exactly-one check
        fcn, names = equation_model(req.equation)
        if not names:
            raise ValueError("equation has no free parameters to fit")
    n_par, k = len(names), len(req.datasets)
    lower = _bounds(req.lower, -math.inf, n_par, "lower")
    upper = _bounds(req.upper, math.inf, n_par, "upper")
    if req.model is not None:
        lower, upper = with_domain_bounds(req.model, lower, upper)

    held = held_rows(req.fixed, k, n_par)

    def auto_rows() -> list[list[float]]:
        if req.model is not None:
            return [[float(v) for v in auto_guess(req.model, s.x, s.y)] for s in req.datasets]
        # Data-driven starts per dataset (blank guesses, finding 14);
        # held parameters keep the legacy 1.0.
        return [auto_start(fcn, names, s.x, s.y, lower=lower, upper=upper, fixed=held[i])
                for i, s in enumerate(req.datasets)]

    p0, typed = resolve_start_rows(req.p0, k, n_par, held, auto_rows)
    for i in range(k):  # one predicate, shared with the UI's refusal (lib/paramRowCheck)
        check_collapsed_bounds(names, lower, upper, held[i])
        check_held_starts(names, p0[i], held[i], lower, upper)

    weights: list[Any] | None = None
    if any(s.dy is not None for s in req.datasets):
        weights = [None if s.dy is None else weights_from_dy(s.dy, len(s.x)) for s in req.datasets]

    return _Problem(
        members=None,
        fcn=fcn,
        names=names,
        series=[(s.x, s.y) for s in req.datasets],
        constraints=[{"param_name": c.param_name, "datasets": c.datasets} for c in req.constraints],
        p0=p0,
        lower=lower,
        upper=upper,
        weights=weights,
        fixed=req.fixed,
        covariance=req.covariance,
        max_iter=req.max_iter,
        model=req.model,
        typed_start=typed,
        scale_errors=req.scale_errors,
        fcns=fcns,
        smears=smears,
    )


def _prepare_multi(req: GlobalFitRequest) -> _Problem:
    """Per-dataset models: one ``MemberModel`` per dataset (``calc.global_multi_model``)."""
    assert req.dataset_models is not None
    if any(s.resolution is not None for s in req.datasets):
        raise ValueError("a resolution is not applied with per-dataset models; use one model")
    if (req.model is not None or req.equation is not None or req.p0 is not None
            or req.lower is not None or req.upper is not None or req.fixed is not None):
        raise ValueError("with dataset_models give the model, start, bounds and holds "
                         "per dataset, not at the top level")
    if not req.datasets:
        raise ValueError("need at least one dataset")
    if len(req.dataset_models) != len(req.datasets):
        raise ValueError(f"dataset_models needs one entry per dataset: {len(req.datasets)} "
                         f"datasets, {len(req.dataset_models)} models")
    for i, s in enumerate(req.datasets):
        if len(s.x) != len(s.y):
            raise ValueError(f"dataset {i}: x and y must be the same length")
        if not s.x:
            raise ValueError(f"dataset {i} has no points")
    members = [resolve_member(i, spec, s.x, s.y)
               for i, (spec, s) in enumerate(zip(req.dataset_models, req.datasets, strict=True))]
    constraints = [{"param_name": c.param_name, "datasets": c.datasets} for c in req.constraints]
    validate_constraints(members, constraints)
    weights: list[Any] | None = None
    if any(s.dy is not None for s in req.datasets):
        weights = [None if s.dy is None else weights_from_dy(s.dy, len(s.x)) for s in req.datasets]
    return _Problem(
        members=members, fcn=members[0].fcn, names=union_names(members),
        series=[(s.x, s.y) for s in req.datasets], constraints=constraints,
        p0=[], lower=None, upper=None, weights=weights, fixed=None,
        covariance=req.covariance, max_iter=req.max_iter, specs=list(req.dataset_models),
        scale_errors=req.scale_errors,
    )


def _models(prob: _Problem) -> list[str | None]:
    """The registry model of each dataset (``None``: a custom equation, not judged)."""
    if prob.specs is not None:
        return [s.model for s in prob.specs]
    return [prob.model] * len(prob.series)


def _peak_notes(out: dict[str, Any], prob: _Problem, key: str = "params") -> None:
    """``peakRangeNotes`` on a global fit: every dataset judged on its OWN resolved parameters
    (shared or local) and its own x range. Additive; ``exitFlag`` / ``warnings`` untouched."""
    names = [str(n) for n in out.get("paramNames", prob.names)]
    notes = global_peak_notes(_models(prob), names, out.get(key) or [], prob.series)
    if notes:
        out["peakRangeNotes"] = notes


def _solve(
    prob: _Problem,
    progress: ProgressFn | None = None,
    abort_check: AbortFn | None = None,
) -> dict[str, Any]:
    if prob.members is not None:
        fit = fit_members(prob, prob.members, progress, abort_check)
        # A typed start stands, but a fit that stalled on it is not presented as converged.
        fit = flag_members(prob, fit, progress, abort_check)
        absolute_sigma(fit, prob.weights is not None, prob.scale_errors)
        out_m: dict[str, Any] = to_jsonable({**fit, **joint_statistics(fit, prob.weights)})
        _peak_notes(out_m, prob)
        return out_m

    def run(start: Any) -> dict[str, Any]:
        return global_curve_fit(
            list(prob.series), prob.fcns or prob.fcn, prob.names, prob.constraints,
            init_guess=start, lower=prob.lower, upper=prob.upper, weights=prob.weights,
            fixed=prob.fixed, covariance=prob.covariance, max_iter=prob.max_iter,
            progress_callback=progress, abort_check=abort_check,
        )

    # A typed start stands, but a fit that stalled on it is not presented as
    # converged (calc.fit_start_fallback, the same predicate as /fit).
    result = flag_single(prob, run, run(prob.p0))
    absolute_sigma(result, prob.weights is not None, prob.scale_errors)
    out: dict[str, Any] = to_jsonable({**result, **joint_statistics(result, prob.weights)})
    out["paramNames"] = prob.names
    if prob.model in SANS_MODELS:  # each dataset says whether it was smeared, and by which column
        said = [smearing_fields(prob.model, r) for r in prob.smears or [None] * len(prob.series)]
        out["smearing"] = [f["smearing"] for f in said]
        out["smearedBy"] = [f.get("smearedBy", "") for f in said]
    _peak_notes(out, prob)
    return out


def _checked(req: GlobalFitRequest) -> _Problem:
    """``_prepare`` plus the sharing-group and held-parameter checks (unknown
    parameter, out-of-range dataset, a shared parameter held in only some of
    its datasets), so both routes 422 before any fitting starts."""
    if req.fixed is None:  # a request that gives no flags keeps the model's default holds
        req = req.model_copy(update={"fixed": default_fixed(req.model, None)})
    try:
        prob = _prepare(req)
        if prob.members is None:
            groups = share_groups(prob.constraints, prob.names, len(prob.series))
            _check_held(prob, groups)
            check_held_shared_starts(req.p0, req.fixed, groups, prob.names)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return prob


def _check_held(prob: _Problem, groups: list[dict[str, Any]]) -> None:
    """Validate ``fixed`` against the sharing layout without fitting."""
    if prob.fixed is None:
        return
    k, p = len(prob.series), len(prob.names)
    _, super_idx, n_super = slot_layout(groups, k, p)
    held_slots(prob.fixed, k, p, super_idx, n_super)


@router.post("/global")
def global_fit_route(req: GlobalFitRequest) -> dict[str, Any]:
    """Fit one model to several datasets with shared parameters (synchronous)."""
    prob = _checked(req)
    try:
        return _solve(prob)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/global/job")
def global_fit_job(req: GlobalFitRequest) -> dict[str, Any]:
    """Queue the global fit; poll ``GET /api/jobs/{id}`` and fetch ``/result``.

    Progress is the Nelder-Mead iteration (``fraction`` = iteration /
    ``max_iter``, an upper bound). A cancel stops the fit at its next model
    evaluation and ends the job ``cancelled`` with no partial result.
    """
    prob = _checked(req)

    def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
        try:
            return _solve(prob, progress, abort_check)
        except GlobalFitCancelled as exc:
            raise JobCancelled(str(exc)) from exc

    try:
        return {"job_id": jobs.submit(run_job, label="Global fit")}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc


_COMPARE_FIT_KEYS = ("params", "errors", "shared", "exitFlag", "warnings", "nTotal", "nFree")


def _compare(
    prob: _Problem,
    progress: ProgressFn | None = None,
    abort_check: AbortFn | None = None,
) -> dict[str, Any]:
    if prob.fcns is not None:
        raise ValueError("compare datasets does not apply a resolution; compare without one")
    shared = [str(c["param_name"]) for c in prob.constraints]
    for c in prob.constraints:
        if sorted(c["datasets"]) != list(range(len(prob.series))):
            raise ValueError("compare datasets tests parameters shared across ALL datasets")
    out = compare_datasets(
        list(prob.series), prob.fcn, prob.names, shared,
        init_guess=prob.p0, lower=prob.lower, upper=prob.upper, weights=prob.weights,
        fixed=prob.fixed, covariance=prob.covariance, max_iter=prob.max_iter,
        progress_callback=progress, abort_check=abort_check,
    )
    flag_compare(prob, out, progress, abort_check)
    for key in ("sharedFit", "separateFit"):
        out[key] = {k: out[key][k] for k in _COMPARE_FIT_KEYS if k in out[key]}
    res: dict[str, Any] = to_jsonable(out)
    res["paramNames"] = prob.names
    # The two fits judged separately: the shared fit is the one a shared-parameter claim rests on.
    for key in ("sharedFit", "separateFit"):
        _peak_notes(res[key], prob)
    return res


def _checked_compare(req: GlobalFitRequest) -> _Problem:
    """``_checked`` plus the compare-specific rules (>= 2 datasets, a named
    shared parameter), so both routes 422 before any fitting starts."""
    prob = _checked(req)
    if prob.members is not None:
        raise HTTPException(
            status_code=422,
            detail="compare datasets tests one model on every dataset; "
                   "it cannot compare datasets that have different models")
    if len(prob.series) < 2:
        raise HTTPException(status_code=422, detail="compare datasets needs at least two datasets")
    given = [s.dy is not None for s in req.datasets]
    if any(given) and not all(given):
        raise HTTPException(
            status_code=422,
            detail="give dy for every dataset or for none: a pooled F-test over mixed "
                   "weighted and unweighted datasets has no common variance scale")
    if not prob.constraints:
        raise HTTPException(
            status_code=422,
            detail="name at least one parameter to test as shared across the datasets")
    return prob


@router.post("/compare-datasets")
def compare_datasets_route(req: GlobalFitRequest) -> dict[str, Any]:
    """Extra-sum-of-squares F-test: do the ``constraints`` parameters share ONE
    value across all datasets (restricted fit) or does each dataset need its own
    (full fit)? Same request as ``/global``; the constraints are the hypothesis
    under test and must each span every dataset."""
    prob = _checked_compare(req)
    try:
        return _compare(prob)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@router.post("/compare-datasets/job")
def compare_datasets_job(req: GlobalFitRequest) -> dict[str, Any]:
    """Queue the dataset comparison on the poll-model job runner (two global
    fits); cancel stops it at the next model evaluation."""
    prob = _checked_compare(req)

    def run_job(progress: ProgressFn, abort_check: AbortFn) -> Any:
        try:
            return _compare(prob, progress, abort_check)
        except GlobalFitCancelled as exc:
            raise JobCancelled(str(exc)) from exc

    try:
        return {"job_id": jobs.submit(run_job, label="Compare datasets")}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
