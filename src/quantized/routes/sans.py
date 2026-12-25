"""Thin small-angle scattering routes: Guinier, power law / Porod, derived plots.

Wraps ``calc.sans_guinier`` / ``calc.sans_powerlaw`` / ``calc.sans_transforms``.
Slit-smeared data (a ``dQl`` column) are refused for a Guinier fit (the slit changes the
curve and nothing here desmears it); the power law and the model fit smear the MODEL instead.
A ``dq`` column (Gaussian sigma per point) smears the power law and the models the same way.
"""

from __future__ import annotations

from typing import Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.sans_guinier import guinier_fit
from quantized.calc.sans_model_fit import fit_sans_model
from quantized.calc.sans_powerlaw import power_law_fit
from quantized.calc.sans_transforms import KINDS, transform
from quantized.calc.unit_convert import unit_convert
from quantized.routes._errors import CALC_ERRORS

router = APIRouter(prefix="/api/sans", tags=["sans"])

QUnit = Literal["1/A", "1/nm"]


class SansCurve(BaseModel):
    """I(Q): ``q`` in 1/Å or 1/nm (``q_unit``), ``i`` in any intensity unit, optional ``di``."""

    q: list[float]
    i: list[float]
    di: list[float] | None = None
    q_unit: QUnit = "1/A"
    i_unit: str = ""  # blank = the file gave none; nothing is assumed
    # The data carry a slit-smearing width (dQl). Fit routes refuse them.
    slit_length: float | None = None
    # Pinhole resolution: the Gaussian sigma of Q at each point, same unit as ``q``. Smears the
    # power law and the models. Absent: not smeared.
    dq: list[float] | None = None


class GuinierRequest(SansCurve):
    form: Literal["sphere", "rod", "disc"] = "sphere"
    q_min: float | None = None
    q_max: float | None = None
    auto: bool = False


class GuinierResult(BaseModel):
    form: str
    size_name: str
    intercept_name: str
    size: float | None
    size_err: float | None
    size_err_scaled: float | None
    i0: float
    i0_err: float
    i0_err_scaled: float
    slope: float
    slope_err: float
    intercept: float
    intercept_err: float
    q_first: float
    q_last: float
    qsize_min: float | None
    qsize_max: float | None
    qsize_limit: float
    over_limit: bool
    n_points: int
    index_first: int
    index_last: int
    used_indices: list[int]
    chi2_red: float | None
    r2: float | None
    weighted: bool
    curvature_t: float | None
    upturn: bool
    auto: bool
    points_skipped_low_q: int
    x: list[float]
    y: list[float]
    y_err: list[float] | None
    residuals: list[float]
    warnings: list[str]
    notes: list[str]
    thickness: float | None
    radius_uniform: float | None
    length_unit: str


class PowerLawRequest(SansCurve):
    q_min: float | None = None
    q_max: float | None = None
    n_fixed: float | None = None
    background: float | None = None
    fit_background: bool = True


class PowerLawResult(BaseModel):
    describes_data: bool = True  # False: the curve leaves the data's range; none is drawn
    exponent: float
    exponent_err: float
    exponent_fixed: bool
    constant: float
    constant_err: float
    background: float
    background_err: float
    background_fitted: bool
    q_first: float
    q_last: float
    n_points: int
    decades: float
    chi2_red: float | None
    weighted: bool
    reading: str
    used_indices: list[int]
    curve: list[float]
    warnings: list[str]
    smearing: Literal["none", "pinhole", "slit"] = "none"


class TransformRequest(SansCurve):
    kind: Literal["kratky", "porod", "zimm", "guinier", "kratky_dimensionless"]
    rg: float | None = None
    i0: float | None = None
    q_min: float | None = None
    q_max: float | None = Field(default=None)


class TransformResult(BaseModel):
    kind: str
    name: str
    x: list[float]
    y: list[float]
    y_err: list[float] | None
    x_label: str
    y_label: str
    used_indices: list[int]
    slit_smeared: bool


def _arrays(req: SansCurve) -> tuple[np.ndarray, np.ndarray, np.ndarray | None]:
    if len(req.q) != len(req.i) or (req.di is not None and len(req.di) != len(req.q)):
        raise HTTPException(status_code=422, detail="q, I and dI must have the same length")
    return (
        np.asarray(req.q, dtype=float),
        np.asarray(req.i, dtype=float),
        None if req.di is None else np.asarray(req.di, dtype=float),
    )


def _dq(req: SansCurve, n: int) -> np.ndarray | None:
    if req.dq is None:
        return None
    if len(req.dq) != n:
        raise HTTPException(status_code=422, detail="q and dQ must have the same length")
    return np.asarray(req.dq, dtype=float)


def _refuse_slit(req: SansCurve, what: str) -> None:
    if req.slit_length is not None:
        unit = req.q_unit
        raise HTTPException(
            status_code=422,
            detail=(
                f"These data are slit smeared (slit length dQl = {req.slit_length:g} {unit}). "
                f"{what} from slit-smeared data "
                "is not the value for the sample unless the data are desmeared first, and this "
                "tool does not desmear. "
                "Use the power law or a model fit here (they smear the model by the slit), "
                "or desmear the data (for example in SasView or IGOR)."
            ),
        )


@router.post("/guinier", response_model=GuinierResult)
def guinier(req: GuinierRequest) -> GuinierResult:
    """Guinier line (sphere, rod or disc form) over a chosen or automatic range."""
    _refuse_slit(req, "A radius of gyration")
    q, i, di = _arrays(req)
    try:
        r = guinier_fit(q, i, di, req.form, req.q_min, req.q_max, req.auto)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    r["length_unit"] = "Å" if req.q_unit == "1/A" else "nm"
    for k in ("size", "size_err", "size_err_scaled"):
        if r[k] != r[k]:
            r[k] = None
    for k in ("qsize_min", "qsize_max"):
        if r[k] != r[k]:
            r[k] = None
    if r["r2"] != r["r2"]:
        r["r2"] = None
    if r["chi2_red"] is not None and r["chi2_red"] != r["chi2_red"]:
        r["chi2_red"] = None
    return GuinierResult(**r)


@router.post("/power-law", response_model=PowerLawResult)
def power_law(req: PowerLawRequest) -> PowerLawResult:
    """``I = P Q^-n + B`` over a Q range (n = 4 held gives the Porod constant)."""
    q, i, di = _arrays(req)
    try:
        r = power_law_fit(
            q, i, di, req.q_min, req.q_max, req.n_fixed, req.background, req.fit_background,
            _dq(req, q.size), req.slit_length,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    if r["chi2_red"] is not None and r["chi2_red"] != r["chi2_red"]:
        r["chi2_red"] = None
    return PowerLawResult(**r)


@router.post("/transform", response_model=TransformResult)
def derived_plot(req: TransformRequest) -> TransformResult:
    """Kratky, Porod (I Q^4), Zimm or Guinier values as a new x / y pair with propagated errors."""
    q, i, di = _arrays(req)
    if req.q_min is not None or req.q_max is not None:
        keep = np.ones(q.shape, dtype=bool)
        if req.q_min is not None:
            keep &= q >= req.q_min
        if req.q_max is not None:
            keep &= q <= req.q_max
        offset = np.flatnonzero(keep)
        q, i = q[keep], i[keep]
        di = None if di is None else di[keep]
    else:
        offset = np.arange(q.size)
    try:
        r = transform(req.kind, q, i, di, req.q_unit, req.i_unit, req.rg, req.i0)
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    r["used_indices"] = [int(offset[k]) for k in r["used_indices"]]
    assert req.kind in KINDS
    return TransformResult(**r, slit_smeared=req.slit_length is not None)


class ModelFitRequest(SansCurve):
    model: str
    q_min: float | None = None
    q_max: float | None = None
    p0: list[float | None] | None = None  # null entries: the automatic start
    fixed: list[bool] | None = None
    lower: list[float | None] | None = None
    upper: list[float | None] | None = None


class ModelFitResult(BaseModel):
    describes_data: bool = True
    model: str
    param_names: list[str]
    params: list[float]
    errors: list[float | None]
    fixed: list[bool]
    chi2_red: float | None
    r2: float | None
    weighted: bool
    n_points: int
    used_indices: list[int]
    curve: list[float]
    curve_unsmeared: list[float]
    residuals: list[float]
    smearing: Literal["none", "pinhole", "slit"]
    warnings: list[str]


def _fin(v: float) -> float | None:
    return float(v) if np.isfinite(v) else None


@router.post("/model-fit", response_model=ModelFitResult)
def model_fit(req: ModelFitRequest) -> ModelFitResult:
    """A sphere, shell or cylinder model fitted to I(Q), smeared by ``dq`` or the slit."""
    if req.model not in FIT_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")
    q, i, di = _arrays(req)
    # The models are written for Q in 1/A (lengths in A, intensity in 1/cm). Q in 1/nm used to
    # go in as it was: the radius came back ten times too small under its "A" label and the
    # scale a thousand times too large. Everything that is a Q is converted first.
    # "Ang" is the unit parser's angstrom ("A" alone is the ampere).
    unit = "1/nm" if req.q_unit == "1/nm" else "1/Ang"
    to_a = float(unit_convert(1.0, unit, "1/Ang")[1]["factor"])
    dq = _dq(req, q.size)
    try:
        r = fit_sans_model(
            req.model, q * to_a, i, di,
            None if dq is None else dq * to_a,
            None if req.slit_length is None else req.slit_length * to_a,
            None if req.q_min is None else req.q_min * to_a,
            None if req.q_max is None else req.q_max * to_a,
            req.p0, req.fixed, req.lower, req.upper,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    warnings = [str(w) for w in r.get("warnings", [])]
    if to_a != 1.0:
        warnings.append(
            "Q was converted from 1/nm to 1/Å for the fit: the lengths are in Å and the "
            "scattering length densities in 10⁻⁶ Å⁻², as their labels say."
        )
    if r["smearing"] == "none":
        warnings.append(
            "Not smeared: no resolution column was given, so the model is compared with the "
            "data as if the instrument had perfect resolution."
        )
    return ModelFitResult(
        model=req.model,
        param_names=r["paramNames"],
        params=[float(v) for v in r["params"]],
        errors=[_fin(v) for v in r["errors"]],
        fixed=r["fixed"],
        chi2_red=_fin(r["chiSqRed"]),
        r2=_fin(r["R2"]),
        weighted=r["weighted"],
        n_points=len(r["used_indices"]),
        used_indices=r["used_indices"],
        curve=[float(v) for v in r["curve"]],
        curve_unsmeared=[float(v) for v in r["curve_unsmeared"]],
        residuals=[float(v) for v in (i[r["used_indices"]] - np.asarray(r["curve"]))],
        smearing=r["smearing"],
        describes_data=r["describes_data"],
        warnings=warnings,
    )
