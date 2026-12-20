"""Thin magnetometry routes. Wraps ``calc.magnetometry`` (golden vs MATLAB):
hysteresis-loop analysis, background subtraction (TWO distinct routines --
``subtract-background`` is the one-sided high-T fit for M-vs-T,
``subtract-hysteresis-background`` is the two-tail susceptibility removal plus
re-centring for an M-vs-H loop; they are not interchangeable, see the calc
docstrings), sample-aware unit conversion, explicit-basis sample normalization
(``/normalize``, MAIN_PLAN #42), and named-geometry internal-field
correction. Validate -> call the pure fn -> serialize; no analysis here.

Every series field here is ``list[float]``: a JSON ``null`` (what a JavaScript
NaN stringifies to) is REJECTED with one validation error per element. Callers
must drop their gaps first -- the frontend does so in
``lib/api/finitePairs.ts`` and restores them, row-aligned, afterwards.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from fastapi import APIRouter
from pydantic import BaseModel, Field

from quantized.calc.magnetic import demag_named
from quantized.calc.magnetometry import convert_mag_units, hysteresis_analysis
from quantized.calc.magnetometry_background import (
    hysteresis_tail_check_rows,
    subtract_hysteresis_background_rows,
    subtract_mag_background_rows,
)
from quantized.calc.magnetometry_demag import demag_correct_field
from quantized.calc.magnetometry_loop_table import analyze_loops
from quantized.calc.magnetometry_normalization import normalize_mag_moment
from quantized.routes._errors import call_calc
from quantized.routes._payload import to_jsonable

router = APIRouter(prefix="/api/magnetometry", tags=["magnetometry"])


class HysteresisRequest(BaseModel):
    h: list[float]
    m: list[float]
    saturation_fraction: float = 0.8
    pre_smooth: int = 0
    virgin_detect: bool = True
    # Names the field unit in the notes ("100 Oe apart"); the numbers are in the unit sent.
    field_unit: str = ""


class HeldColumn(BaseModel):
    """A column that is held per loop (temperature, ...), one value per row of ``h``."""

    name: str
    values: list[float]


class HysteresisLoopsRequest(BaseModel):
    h: list[float]
    m: list[float]
    held: list[HeldColumn] = Field(default_factory=list)
    saturation_fraction: float = 0.8
    # False = only say how many loops there are (the single-loop path then analyses as before).
    analyse: bool = True
    subtract_background: bool = False
    field_unit: str = ""


class SubtractBgRequest(BaseModel):
    temperature: list[float]
    moment: list[float]
    fit_range: tuple[float, float] | None = None
    auto_fraction: float = 0.1
    # One flag per row: the rows the fit reads (None = every row). The subtraction is
    # applied to every row either way, so the output stays row-aligned.
    fit_rows: list[bool] | None = None


class HysteresisBgRequest(BaseModel):
    h: list[float]
    m: list[float]
    hi_fraction: float = 0.7
    min_points: int = 4
    fit_rows: list[bool] | None = None


class ConvertUnitsRequest(BaseModel):
    x: list[float]
    y: list[float]
    from_field: str = "Oe"
    to_field: str = "Oe"
    from_moment: str = "emu"
    to_moment: str = "emu"
    sample_mass: float = 0.0
    sample_volume: float = 0.0


class QuantityIn(BaseModel):
    """One entered sample quantity: the value as typed (``None`` = blank) and
    its unit. Canonical conversion happens in ``calc.sample_geometry``."""

    value: float | None = None
    unit: str = ""


class SampleProfileIn(BaseModel):
    mass: QuantityIn | None = None
    volume: QuantityIn | None = None
    area: QuantityIn | None = None
    width: QuantityIn | None = None
    length: QuantityIn | None = None
    diameter: QuantityIn | None = None
    film_thickness: QuantityIn | None = None


class NormalizeRequest(BaseModel):
    x: list[float]
    y: list[float]
    from_field: str = "Oe"
    to_field: str = "Oe"
    from_moment: str = "emu"
    basis: str = "none"
    to_moment: str = "emu"
    geometry: str = ""
    profile: SampleProfileIn = Field(default_factory=SampleProfileIn)


class DemagCorrectRequest(BaseModel):
    field: list[float]
    magnetization: list[float]
    shape: str
    field_unit: str
    magnetization_unit: str
    magnetization_errors: list[list[float]] = Field(default_factory=list)
    # Applied-field 1-sigma columns (in field_unit), combined in quadrature.
    field_errors: list[list[float]] = Field(default_factory=list)


@router.post("/hysteresis")
def hysteresis(req: HysteresisRequest) -> dict[str, Any]:
    """Analyze an M-H loop -> Hc / Mr / Ms / squareness / loop area / SFD."""
    result = call_calc(hysteresis_analysis,
        req.h,
        req.m,
        saturation_fraction=req.saturation_fraction,
        pre_smooth=req.pre_smooth,
        virgin_detect=req.virgin_detect,
        field_unit=req.field_unit,
    )
    return to_jsonable(result)  # type: ignore[no-any-return]


@router.post("/hysteresis-loops")
def hysteresis_loops(req: HysteresisLoopsRequest) -> dict[str, Any]:
    """Find the loops in one worksheet (a held column that steps, repeated sweeps) and
    analyse each on its own rows: Hc / Mr / Ms per loop, never a branch pair across loops."""
    result = call_calc(analyze_loops,
        req.h,
        req.m,
        {c.name: c.values for c in req.held},
        analyse=req.analyse,
        subtract_background=req.subtract_background,
        saturation_fraction=req.saturation_fraction,
        field_unit=req.field_unit,
    )
    return to_jsonable(result)  # type: ignore[no-any-return]


@router.post("/subtract-background")
def subtract_background(req: SubtractBgRequest) -> dict[str, Any]:
    """Subtract a linear high-T background from M(T)."""
    corrected, slope, intercept, warning = call_calc(subtract_mag_background_rows,
        req.temperature,
        req.moment,
        fit_rows=req.fit_rows,
        fit_range=req.fit_range,
        auto_fraction=req.auto_fraction,
    )
    return {
        "corrected": to_jsonable(corrected),
        "slope": to_jsonable(slope),
        "intercept": to_jsonable(intercept),
        "warning": warning,
    }


@router.post("/subtract-hysteresis-background")
def subtract_hysteresis_bg(req: HysteresisBgRequest) -> dict[str, Any]:
    """Remove a linear dia/paramagnetic background from an M-H loop and centre it
    vertically (per-tail slope + saturation-midpoint offset, so no vertical shift
    remains)."""
    corrected, slope, offset, warning = call_calc(subtract_hysteresis_background_rows,
        req.h, req.m, fit_rows=req.fit_rows, hi_fraction=req.hi_fraction, min_points=req.min_points
    )
    tails = call_calc(hysteresis_tail_check_rows,
        req.h, req.m, fit_rows=req.fit_rows, hi_fraction=req.hi_fraction
    )
    return {
        "corrected": to_jsonable(corrected),
        "slope": to_jsonable(slope),
        "offset": to_jsonable(offset),
        "warning": warning,
        # The tails the background was read from are still open: it is not reliable.
        "tails_open": tails.open,
        "tail_opening": to_jsonable(tails.ratio),
        "tail_message": tails.message,
    }


@router.post("/convert-units")
def convert_units(req: ConvertUnitsRequest) -> dict[str, Any]:
    """Convert field (x) + moment (y) units (sample-aware)."""
    x_out, y_out, x_unit, y_unit, warning = call_calc(convert_mag_units,
        req.x,
        req.y,
        from_field=req.from_field,
        to_field=req.to_field,
        from_moment=req.from_moment,
        to_moment=req.to_moment,
        sample_mass=req.sample_mass,
        sample_volume=req.sample_volume,
    )
    return {
        "x": to_jsonable(np.asarray(x_out, dtype=float)),
        "y": to_jsonable(np.asarray(y_out, dtype=float)),
        "x_unit": x_unit,
        "y_unit": y_unit,
        "warning": warning,
    }


@router.post("/normalize")
def normalize(req: NormalizeRequest) -> dict[str, Any]:
    """Explicit-basis moment normalization (none/mass/area/volume) + field
    conversion, returning the full calculation record for provenance."""
    out = call_calc(normalize_mag_moment,
        req.x,
        req.y,
        from_field=req.from_field,
        to_field=req.to_field,
        from_moment=req.from_moment,
        basis=req.basis,
        to_moment=req.to_moment,
        profile=req.profile.model_dump(exclude_none=True),
        geometry=req.geometry,
    )
    return to_jsonable(out)  # type: ignore[no-any-return]


@router.post("/demag-correct")
def demag_correct(req: DemagCorrectRequest) -> dict[str, Any]:
    """Apply a named-geometry demagnetization correction to an M(H) dataset."""
    factor = call_calc(demag_named, req.shape)
    corrected, errors = call_calc(
        demag_correct_field,
        req.field,
        req.magnetization,
        n_factor=float(factor["Nz"]),
        field_unit=req.field_unit,
        magnetization_unit=req.magnetization_unit,
        magnetization_errors=req.magnetization_errors,
        field_errors=req.field_errors,
    )
    return {
        "field": to_jsonable(corrected),
        "field_errors": to_jsonable(errors),
        "field_unit": req.field_unit,
        "magnetization_unit": req.magnetization_unit,
        "shape": factor["shape"],
        "n_factor": factor["Nz"],
        "n_cgs": factor["n_cgs"],
    }
