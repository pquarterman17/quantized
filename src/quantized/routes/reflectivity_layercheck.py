"""Thin routes: "do I need this?" (``calc.refl_layercheck``, ``calc.refl_rank``).

* ``POST /api/reflectivity/layercheck/preview``: what taking a part out does to the model (the
  values that go, the notes, the starts of the refit), with no fit; a part that cannot be asked
  about is a 422 with the one-sentence reason.
* ``POST /api/reflectivity/layercheck/job``: the check itself (two fits, the verdict; the
  evidence when ``thorough``), queued; poll ``/api/jobs/{id}``.
* ``POST /api/reflectivity/layercheck/rank/job``: several saved fits of the same data ranked;
  fits whose data, Q range or weighting differ are refused with the reason.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.refl_layercheck import PART_KINDS, check_part, reduce_part
from quantized.calc.refl_layercheck_stats import JUDGE_RANGE
from quantized.calc.refl_multistart import MAX_STARTS
from quantized.calc.refl_rank import rank_fits, same_data
from quantized.jobs import AbortFn, JobCancelled, JobQueueFullError, ProgressFn, jobs
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable
from quantized.routes.reflectivity import _check_units
from quantized.routes.reflectivity_models import (
    FIT_MAX_CHANNELS,
    FIT_MAX_GRADED,
    FIT_MAX_PARAMETERS,
    ReflFitChannel,
    ReflFitParameter,
    ReflFitRequest,
    ReflGradedLayer,
    ReflRepeat,
)

router = APIRouter(prefix="/api/reflectivity/layercheck", tags=["reflectivity"])


class LayerCheckPart(BaseModel):
    """What to ask about: ``layer`` (``layer``), ``dead_layers`` (``layer``), ``gradient``
    (``layer``), ``domain`` (nothing more), ``own_value`` and ``zero`` (``name``)."""

    kind: Literal["layer", "dead_layers", "gradient", "domain", "own_value", "zero"]
    layer: int | None = Field(default=None, ge=1, le=200)
    name: str | None = Field(default=None, max_length=120)


class LayerCheckRequest(ReflFitRequest):
    """The fit request of the model WITH the part, the part, and how hard to look."""

    part: LayerCheckPart
    thorough: bool = False
    evidence: Literal["importance", "nested"] = "importance"
    starts: int = Field(default=4, ge=1, le=MAX_STARTS)


class RankFit(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    parameters: list[ReflFitParameter] = Field(min_length=1, max_length=FIT_MAX_PARAMETERS)
    channels: list[ReflFitChannel] = Field(min_length=1, max_length=FIT_MAX_CHANNELS)
    graded: list[ReflGradedLayer] = Field(default_factory=list, max_length=FIT_MAX_GRADED)
    repeats: list[ReflRepeat] = Field(default_factory=list)


class RankRequest(BaseModel):
    fits: list[RankFit] = Field(min_length=2, max_length=8)
    weighting: Literal["dr", "log"] = "dr"
    thorough: bool = False
    max_nfev: int = Field(default=200, ge=1, le=2000)
    seed: int = Field(default=0, ge=0, le=2**32 - 1)


def _part(req: LayerCheckRequest) -> dict[str, Any]:
    p = req.part.model_dump(exclude_none=True)
    if p["kind"] in ("layer", "dead_layers", "gradient") and "layer" not in p:
        raise HTTPException(status_code=422, detail=f"asking about {p['kind']} needs a layer")
    if p["kind"] in ("own_value", "zero") and "name" not in p:
        raise HTTPException(status_code=422, detail=f"asking about {p['kind']} needs a name")
    assert p["kind"] in PART_KINDS
    return p


def _model(req: LayerCheckRequest) -> tuple[list[dict[str, Any]], list[dict[str, Any]],
                                            list[dict[str, Any]], list[dict[str, Any]]]:
    return ([p.model_dump() for p in req.parameters], [c.model_dump() for c in req.channels],
            [g.model_dump() for g in req.graded], [r.model_dump() for r in req.repeats])


@router.get("/limits")
def limits_route() -> dict[str, Any]:
    """The reduced chi-squared range a check can judge in (the screen waits outside it)."""
    return {"judge_range": JUDGE_RANGE}


@router.post("/preview")
def preview_route(req: LayerCheckRequest) -> dict[str, Any]:
    """What the model without the part is, before anything is fitted."""
    params, chans, graded, repeats = _model(req)
    red = call_calc(reduce_part, params, chans, graded or None, repeats or None, _part(req))
    return {
        "what": red.what, "removed": red.removed, "values_removed": red.n_free_removed,
        "notes": red.notes, "starts": [label for label, _ in red.starts],
        "renamed": red.name_map,
    }


@router.post("/job")
def check_job_route(req: LayerCheckRequest) -> dict[str, Any]:
    """The check, queued; the result is ``calc.refl_layercheck.check_part``'s dict."""
    _check_units(req, "fit")
    params, chans, graded, repeats = _model(req)
    part = _part(req)
    call_calc(reduce_part, params, chans, graded or None, repeats or None, part)  # 422 up front

    def run(progress: ProgressFn, abort_check: AbortFn) -> Any:
        try:
            return to_jsonable(check_part(
                params, chans, part, weighting=req.weighting, graded=graded or None,
                repeats=repeats or None, thorough=req.thorough, evidence=req.evidence,
                starts=req.starts, seed=req.seed, max_nfev=req.max_nfev,
                abort_check=abort_check, progress=progress))
        except FitAborted as exc:
            raise JobCancelled(str(exc)) from exc

    try:
        return {"job_id": jobs.submit(run, interactive=True, label="Layer check")}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc


@router.post("/rank/job")
def rank_job_route(req: RankRequest) -> dict[str, Any]:
    """Several saved fits of one data set ranked, queued."""
    fits = [{"name": f.name, "parameters": [p.model_dump() for p in f.parameters],
             "channels": [c.model_dump() for c in f.channels], "weighting": req.weighting,
             "graded": [g.model_dump() for g in f.graded] or None,
             "repeats": [r.model_dump() for r in f.repeats] or None} for f in req.fits]
    for f in fits[1:]:  # refused here, as a 422, not as a failed job
        why = call_calc(same_data, fits[0], f)
        if why:
            raise HTTPException(status_code=422, detail=why)

    def run(progress: ProgressFn, abort_check: AbortFn) -> Any:
        try:
            return to_jsonable(rank_fits(fits, thorough=req.thorough, seed=req.seed,
                                         max_nfev=req.max_nfev, abort_check=abort_check,
                                         progress=progress))
        except FitAborted as exc:
            raise JobCancelled(str(exc)) from exc

    try:
        return {"job_id": jobs.submit(run, interactive=True, label="Fit ranking")}
    except JobQueueFullError as exc:
        raise HTTPException(status_code=429, detail=str(exc)) from exc
