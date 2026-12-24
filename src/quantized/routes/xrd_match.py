"""``POST /api/reductions/xrd-match``: XRD phase identification (search/match).

Wraps :func:`quantized.calc.phase_match.match_phases`; the method, its figure of merit
and what a confidence level means are documented there. Validate -> call -> serialize.
"""

from __future__ import annotations

from typing import Any, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, FiniteFloat

from quantized.calc.phase_match import (
    MAX_PATTERN_LINES,
    MAX_PATTERNS,
    MAX_STRUCTURE_ATOMS,
    MAX_STRUCTURES,
    match_phases,
)
from quantized.calc.xrd_index import DEFAULT_TOLERANCE_DEG
from quantized.calc.xrd_search import MAX_SEARCH_PEAKS
from quantized.routes._errors import call_calc

router = APIRouter(prefix="/api/reductions", tags=["reductions"])


class PatternLine(BaseModel):
    two_theta: float | None = Field(default=None, gt=0, lt=180, allow_inf_nan=False)
    d: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    intensity: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    label: str = Field(default="", max_length=40)


class PatternIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    formula: str = Field(default="", max_length=60)
    wavelength: float | None = Field(default=None, ge=0.2, le=10, allow_inf_nan=False)
    lines: list[PatternLine] = Field(min_length=1, max_length=MAX_PATTERN_LINES)


class StructureCell(BaseModel):
    """Lengths in Angstrom, angles in degrees."""

    a: float = Field(gt=0, allow_inf_nan=False)
    b: float = Field(gt=0, allow_inf_nan=False)
    c: float = Field(gt=0, allow_inf_nan=False)
    alpha: float = Field(default=90, gt=0, lt=180, allow_inf_nan=False)
    beta: float = Field(default=90, gt=0, lt=180, allow_inf_nan=False)
    gamma: float = Field(default=90, gt=0, lt=180, allow_inf_nan=False)


class StructureAtom(BaseModel):
    symbol: str = Field(min_length=1, max_length=8)
    x: FiniteFloat
    y: FiniteFloat
    z: FiniteFloat
    occupancy: float | None = Field(default=None, ge=0, le=1.5, allow_inf_nan=False)


class StructureIn(BaseModel):
    """A crystal structure to compute a pattern from. ``atoms`` is the FULL cell (symmetry
    applied); without atoms only the line positions its ``centering`` allows are used."""

    name: str = Field(min_length=1, max_length=120)
    formula: str = Field(default="", max_length=200)
    cell: StructureCell
    centering: Literal["P", "F", "I", "A", "B", "C", "R"] = "P"
    atoms: list[StructureAtom] = Field(default_factory=list, max_length=MAX_STRUCTURE_ATOMS)


class XrdMatchRequest(BaseModel):
    # Wavelength is required for 2theta AND d input (fail closed, no assumed Cu Ka1).
    peaks: list[FiniteFloat] = Field(min_length=1, max_length=MAX_SEARCH_PEAKS)
    peak_unit: Literal["two_theta", "d"] = "two_theta"
    intensities: list[FiniteFloat] | None = Field(default=None, max_length=MAX_SEARCH_PEAKS)
    # 1-sigma position errors in the peaks' unit; null where the fit gave none.
    sigmas: list[FiniteFloat | None] | None = Field(default=None, max_length=MAX_SEARCH_PEAKS)
    wavelength: float = Field(ge=0.2, le=10, allow_inf_nan=False)
    ka2_wavelength: float | None = Field(default=None, ge=0.2, le=10, allow_inf_nan=False)
    tolerance: float = Field(default=DEFAULT_TOLERANCE_DEG, ge=0, le=5, allow_inf_nan=False)
    two_theta_min: float = Field(ge=0, lt=180, allow_inf_nan=False)
    two_theta_max: float = Field(gt=0, le=180, allow_inf_nan=False)
    patterns: list[PatternIn] = Field(default_factory=list, max_length=MAX_PATTERNS)
    structures: list[StructureIn] = Field(default_factory=list, max_length=MAX_STRUCTURES)
    include_builtin: bool = True
    elements: list[str] = Field(default_factory=list, max_length=120)
    max_phases: int = Field(default=3, ge=1, le=10)
    min_fom: float = Field(default=0.2, ge=0, le=1, allow_inf_nan=False)
    min_matched: int = Field(default=1, ge=1, le=10)
    strong_fraction: float = Field(default=0.1, ge=0, le=1, allow_inf_nan=False)
    chance_guard: bool = True
    shift: Literal["none", "zero", "displacement"] = "none"
    max_shift: float = Field(default=0.2, ge=0, le=2, allow_inf_nan=False)
    texture: Literal["powder", "single_family"] = "powder"
    substrates: list[str] = Field(default_factory=list, max_length=5)
    exclude_peaks: list[int] = Field(default_factory=list, max_length=MAX_SEARCH_PEAKS)


class XrdMatchedPeak(BaseModel):
    peak_index: int
    two_theta: float
    ref_two_theta: float
    delta: float
    label: str
    obs_intensity: float | None
    ref_intensity: float | None


class XrdReferenceLine(BaseModel):
    two_theta: float
    label: str
    ref_intensity: float | None


class XrdMatchCandidate(BaseModel):
    """One phase scored on the peaks. Positions of its lines include the ``shift``."""

    name: str
    source: Literal["builtin", "structure", "pattern"]
    formula: str
    absences: str
    intensity_basis: Literal["computed", "reference", "none"]
    wavelength_assumed: bool
    orientation: str | None
    fom: float
    f_obs: float
    f_ref: float
    position_term: float
    intensity_term: float | None
    shift: float
    n_matched: int
    n_peaks: int
    n_strong_lines: int
    n_strong_observed: int
    n_reference_lines: int
    n_hidden: int
    expected_by_chance: float
    chance: float
    mean_abs_delta: float
    matches: list[XrdMatchedPeak]
    missing_strong: list[XrdReferenceLine]
    lines: list[XrdReferenceLine]


class XrdIdentifiedPhase(XrdMatchCandidate):
    """A phase accepted into the explanation, with what the evidence supports."""

    step: int
    confidence: Literal["supported", "tentative", "ambiguous", "cannot_discriminate"]
    reasons: list[str]
    ties: list[str]
    alternatives: list[str]
    duplicates: list[str]


class XrdUnexplainedPeak(BaseModel):
    index: int
    two_theta: float
    d: float | None
    intensity: float | None


class XrdExcludedPeak(BaseModel):
    index: int
    two_theta: float
    reason: str


class XrdSkippedPhase(BaseModel):
    name: str
    reason: str


class XrdMatchResult(BaseModel):
    wavelength: float
    tolerance: float
    two_theta_min: float
    two_theta_max: float
    peak_unit: str
    min_fom: float
    texture: str
    shift_kind: str
    n_peaks: int
    n_peaks_outside: int
    n_candidates: int
    n_searched: int
    n_filtered: int
    ranked: list[XrdMatchCandidate]
    phases: list[XrdIdentifiedPhase]
    unexplained: list[XrdUnexplainedPeak]
    excluded: list[XrdExcludedPeak]
    skipped: list[XrdSkippedPhase]
    notes: list[str]


@router.post("/xrd-match", response_model=XrdMatchResult)
def xrd_match_route(req: XrdMatchRequest) -> dict[str, Any]:
    """Peaks -> ranked phases (built-in, structures, stick patterns) and a mixture."""
    args = req.model_dump(exclude={"peaks", "patterns", "structures"})
    return call_calc(
        match_phases,
        req.peaks,
        patterns=[p.model_dump(exclude_none=True) for p in req.patterns],
        structures=[
            {
                "name": s.name, "formula": s.formula, "centering": s.centering,
                "cell": s.cell.model_dump(),
                "atoms": [[a.symbol, a.x, a.y, a.z, a.occupancy] for a in s.atoms],
            }
            for s in req.structures
        ],
        **args,
    )  # fmt: skip
