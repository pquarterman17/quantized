"""Thin route: how long a DREAM uncertainty run would take, before it is queued.

``POST /api/reflectivity/dream/estimate`` takes the body ``/dream`` takes and returns the sampler's own
sizes (``calc.refl_dream.plan_sampling``: chains, generations and an upper bound of model evaluations)
and the time those evaluations cost: evaluations x the request's own cost in point-row units
(``reflectivity_cost.eval_units``) x the measured time of one unit. A run past the five minutes the job
is allowed (``DREAM_DEADLINE_S``) is cut there and returns what it drew, flagged not converged; this
says so before the run starts. A request ``/dream`` would refuse is refused here with the same sentence.
"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from quantized.calc.refl_dream import plan_sampling
from quantized.routes._errors import call_calc
from quantized.routes.reflectivity import DREAM_DEADLINE_S, _check_units
from quantized.routes.reflectivity_cost import eval_units
from quantized.routes.reflectivity_models import ReflDreamRequest

router = APIRouter(prefix="/api/reflectivity", tags=["reflectivity"])

#: Seconds one point-row unit costs inside the sampler, and the fixed cost of one evaluation, measured with real runs
#: (2026-12-22, six requests of 50 to 800 points, 1 to 12 curves, with and without resolution: the estimate ran 1.0 to
#: 1.5 times the real clock). tests/test_api_reflectivity_dream_estimate.py keeps it within a factor of four.
SECONDS_PER_UNIT = 7.5e-8
OVERHEAD_S = 5.0e-5


class ReflDreamEstimate(BaseModel):
    n_free: int
    n_chains: int
    n_generations: int
    #: An upper bound of the model evaluations the run makes.
    n_evaluations: int
    #: The cost of one model evaluation, in point-row units (``reflectivity_cost``).
    eval_units: int
    #: The estimated wall clock of the whole run, in seconds, and the limit the job is cut at.
    seconds: float
    deadline_s: float
    #: True when the estimate is past the limit: the run would stop there and say it had not settled.
    reaches_deadline: bool


@router.post("/dream/estimate", response_model=ReflDreamEstimate)
def dream_estimate(req: ReflDreamRequest) -> dict[str, Any]:
    """The size and estimated time of the run ``/dream`` would queue for this request."""
    _check_units(req, "run")
    units = max(1, eval_units(req))
    plan = call_calc(
        plan_sampling,
        [p.model_dump() for p in req.parameters],
        [c.model_dump() for c in req.channels],
        centre=req.centre,
        weighting=req.weighting,
        samples=req.samples,
        burn=req.burn,
        pop=req.pop,
        thin=req.thin,
        band_draws=min(req.band_draws, max(10, 40_000_000 // units)),
        graded=[g.model_dump() for g in req.graded],
        repeats=[r.model_dump() for r in req.repeats],
    )
    seconds = plan["n_evaluations"] * (units * SECONDS_PER_UNIT + OVERHEAD_S)
    return {
        **plan,
        "eval_units": units,
        "seconds": seconds,
        "deadline_s": DREAM_DEADLINE_S,
        "reaches_deadline": seconds > DREAM_DEADLINE_S,
    }
