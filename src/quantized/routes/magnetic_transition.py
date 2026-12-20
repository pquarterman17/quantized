"""Thin route for the transition temperature of an M(T) or chi(T) curve (Curie, Neel, superconducting Tc)."""  # noqa: E501

from __future__ import annotations

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field

from quantized.calc.transition_temperature import transition_temperature
from quantized.routes._errors import call_calc as _call

router = APIRouter(prefix="/api/magnetic", tags=["magnetic"])

MethodName = Literal["steepest", "chi_peak", "fisher", "two_tangent", "sc_step"]
RequestMethod = Literal["auto", "steepest", "chi_peak", "fisher", "two_tangent", "sc_step"]


def _default_methods() -> list[RequestMethod]:
    return ["auto"]


class TransitionRequest(BaseModel):
    temperature: list[float] = Field(max_length=2_000_000, description="Kelvin")
    value: list[float] = Field(max_length=2_000_000, description="M or chi, any unit")
    methods: list[RequestMethod] = Field(default_factory=_default_methods, min_length=1)
    #: Half-width (K) of the smoothing window; omitted = chosen from the noise and the point spacing.  # noqa: E501
    window: float | None = Field(default=None, gt=0, allow_inf_nan=False)


class TransitionCandidate(BaseModel):
    t: float
    relative_size: float


class TransitionRow(BaseModel):
    method: MethodName
    label: str
    ok: bool
    chosen_automatically: bool = False
    window_k: float | None = None
    t: float | None = None
    err: float | None = None
    code: str
    reason: str = ""
    notes: list[str] = []
    snr: float | None = None
    candidates: list[TransitionCandidate] = []
    onset: float | None = None
    onset_err: float | None = None
    t10: float | None = None
    t10_err: float | None = None
    t90: float | None = None
    t90_err: float | None = None
    width: float | None = None
    width_err: float | None = None


class TransitionCurve(BaseModel):
    t: list[float]
    m: list[float]
    dmdt: list[float]


class TransitionBranch(BaseModel):
    label: str
    direction: Literal["warming", "cooling"]
    n_points: int
    n_rows: int
    t_min: float
    t_max: float
    window_k: float
    window_auto: bool
    spacing_k: float
    noise: float
    noise_relative: float
    suggested_method: MethodName
    suggestion_reason: str
    results: list[TransitionRow]
    curve: TransitionCurve


class TransitionHysteresis(BaseModel):
    method: MethodName
    label: str
    delta: float
    err: float
    branches: list[str]
    significant: bool


class TransitionResponse(BaseModel):
    branches: list[TransitionBranch]
    hysteresis: list[TransitionHysteresis]
    notes: list[str]
    suggested_method: MethodName | None
    suggestion_reason: str


@router.post("/transition-temperature", response_model=TransitionResponse)
def transition_temperature_route(req: TransitionRequest) -> TransitionResponse:
    """Tc / T_N / superconducting Tc per temperature sweep and method, each with an error or a reason for none."""  # noqa: E501
    out = _call(transition_temperature, req.temperature, req.value, list(req.methods), req.window)
    return TransitionResponse.model_validate(out)
