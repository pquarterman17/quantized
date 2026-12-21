"""Thin force-curve routes. Wrap ``calc.force_*``.

``/analyze`` runs the whole analysis on the columns of one curve; ``/header``
reads the spring constant and deflection sensitivity a file's header holds;
``/figure`` draws the force-distance figure for the same request (so the figure
and the table can never disagree).
"""

from __future__ import annotations

from typing import Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from pydantic import BaseModel, Field

from quantized.calc.force_curve import ForceResult, ForceSettings, analyze_force_curve
from quantized.calc.force_header import header_hints, header_notes
from quantized.calc.force_input import Columns, build_branches
from quantized.heavy_import import heavy_imports
from quantized.routes._errors import call_calc

router = APIRouter(prefix="/api/force-curve", tags=["force-curve"])


class ForceRequest(BaseModel):
    z: list[float]
    y: list[float]
    layout: Literal["trace", "columns"] = "trace"
    y_retract: list[float] | None = None
    z_retract: list[float] | None = None  # the retract's own Z, when it has one (Bruker)
    single_role: Literal["approach", "retract"] = "approach"
    turn_row: int | None = None
    z_unit: str = "nm"
    defl_unit: str = "V"
    spring_constant: float | None = Field(default=None, gt=0)
    spring_source: str = ""
    sensitivity: float | None = Field(default=None, gt=0)
    sensitivity_source: str = ""
    sensitivity_from_contact: bool = False
    z_direction: Literal["auto", "toward", "away"] = "auto"
    baseline: Literal["auto", "window", "off"] = "auto"
    baseline_window: tuple[float, float] | None = None
    baseline_wave: Literal["auto", "off"] = "auto"
    contact: Literal["crossing", "line", "typed", "fit"] = "crossing"
    contact_z: float | None = None
    model: Literal["none", "hertz", "dmt", "sneddon"] = "none"
    tip_radius_nm: float | None = None
    half_angle_deg: float | None = None
    poisson: float | None = None
    fit_max_indent_nm: float | None = None


class ForceQuantityOut(BaseModel):
    value: float | None
    error: float | None
    unit: str
    source: str
    note: str


class ForceBranchResponse(BaseModel):
    name: Literal["approach", "retract"]
    z: list[float]
    deflection: list[float]  # the work unit, as measured
    baseline: list[float]
    separation: list[float] | None
    force: list[float] | None
    baseline_z: tuple[float, float] | None
    n_dropped: int


class ForceResponse(BaseModel):
    unit: str
    z_direction: Literal["toward", "away"]
    branches: list[ForceBranchResponse]
    quantities: dict[str, ForceQuantityOut]
    notes: list[str]
    warnings: list[str]
    noise: float | None
    noise_unit: str
    events: int
    checks: dict[str, float]
    turn_row: int | None
    runs: list[tuple[int, int]]


class ForceHeaderRequest(BaseModel):
    metadata: dict[str, Any]


class ForceHintOut(BaseModel):
    value: float
    source: str


class ForceHeaderResponse(BaseModel):
    spring_constant: ForceHintOut | None
    sensitivity: ForceHintOut | None
    notes: list[str]


class ForceFigureRequest(ForceRequest):
    fmt: Literal["png", "pdf", "svg"] = "png"
    title: str = ""
    style: str = "default"
    dpi: int | None = None
    filename: str = "force-curve"


def _settings(req: ForceRequest, cols: Columns) -> ForceSettings:
    return ForceSettings(
        z_unit=req.z_unit,
        defl_unit=req.defl_unit,
        spring_constant=req.spring_constant,
        spring_source=req.spring_source,
        sensitivity=req.sensitivity,
        sensitivity_source=req.sensitivity_source,
        sensitivity_from_contact=req.sensitivity_from_contact,
        z_direction=req.z_direction,
        baseline=req.baseline,
        baseline_window=req.baseline_window,
        baseline_wave=req.baseline_wave,
        contact=req.contact,
        contact_z=req.contact_z,
        time_ordered=cols.time_ordered,
        model=req.model,
        tip_radius_nm=req.tip_radius_nm,
        half_angle_deg=req.half_angle_deg,
        poisson=req.poisson,
        fit_max_indent_nm=req.fit_max_indent_nm,
    )


def _run(req: ForceRequest) -> tuple[ForceResult, Columns]:
    if len(req.z) != len(req.y):
        raise HTTPException(
            status_code=422, detail="Z and the deflection must have the same length"
        )
    cols = call_calc(
        build_branches,
        req.z,
        req.y,
        layout=req.layout,
        y_retract=req.y_retract,
        z_retract=req.z_retract,
        single_role=req.single_role,
        turn_row=req.turn_row,
    )
    res = call_calc(analyze_force_curve, cols.approach, cols.retract, _settings(req, cols))
    return res, cols


def _lst(a: Any) -> list[float]:
    return [float(v) for v in np.asarray(a)]


@router.post("/analyze", response_model=ForceResponse)
def analyze(req: ForceRequest) -> ForceResponse:
    """Baseline, contact point, separation, force, adhesion and (optionally) the modulus."""
    res, cols = _run(req)
    branches = [
        ForceBranchResponse(
            name=b.name,  # type: ignore[arg-type]
            z=_lst(b.z),
            deflection=_lst(b.u),
            baseline=_lst(b.baseline),
            separation=None if b.sep is None else _lst(b.sep),
            force=None if b.force is None else _lst(b.force),
            baseline_z=b.baseline_z,
            n_dropped=b.n_dropped,
        )
        for b in res.branches
    ]
    return ForceResponse(
        unit=res.unit,
        z_direction=res.z_direction,  # type: ignore[arg-type]
        branches=branches,
        quantities={
            k: ForceQuantityOut(
                value=v.value, error=v.error, unit=v.unit, source=v.source, note=v.note
            )
            for k, v in res.q.items()
        },
        notes=[*cols.notes, *res.notes],
        warnings=list(res.warnings),
        noise=res.noise,
        noise_unit=res.noise_unit,
        events=res.events,
        checks=res.checks,
        turn_row=None if cols.split is None else cols.split.turn,
        runs=[] if cols.split is None else [(int(a), int(b)) for a, b in cols.split.runs],
    )


@router.post("/header", response_model=ForceHeaderResponse)
def header(req: ForceHeaderRequest) -> ForceHeaderResponse:
    """The spring constant and deflection sensitivity the file's own header holds."""
    hints = header_hints(req.metadata)
    sc, se = hints.get("spring_constant"), hints.get("sensitivity")
    return ForceHeaderResponse(
        spring_constant=None if sc is None else ForceHintOut(value=sc.value, source=sc.source),
        sensitivity=None if se is None else ForceHintOut(value=se.value, source=se.source),
        notes=header_notes(req.metadata),
    )


@router.post("/figure")
def figure(req: ForceFigureRequest) -> Response:
    """The force-distance figure (PNG, PDF or SVG) of the same analysis."""
    with heavy_imports("quantized.calc.force_figure"):  # matplotlib is heavy
        from quantized.calc.force_figure import render_force_figure

    res, _ = _run(req)
    data = call_calc(
        render_force_figure, res, title=req.title, fmt=req.fmt, style=req.style, dpi=req.dpi
    )
    mime = {"png": "image/png", "pdf": "application/pdf", "svg": "image/svg+xml"}[req.fmt]
    safe = (
        "".join(c if c.isalnum() or c in "-_." else "_" for c in req.filename)[:80] or "force-curve"
    )
    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="{safe}.{req.fmt}"'},
    )
