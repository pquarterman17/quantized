"""Thin peak routes. ``/find`` wraps ``calc.peaks.find_peaks_robust`` (golden vs
MATLAB findPeaksRobust); ``/fit`` wraps ``calc.peak_fit.fit_single_peak`` (golden
vs fitSinglePeak); ``/fit-multi`` wraps ``calc.peak_multifit.fit_multi_peak``
(golden vs peakAnalysis.onFitSimultaneous); ``/model-fit`` wraps
``calc.peak_model_fit.fit_peak_model`` (audit P2.4: mixed shapes, per-parameter
start/vary/bounds/ties, metrics and warnings; new capability, not golden). It
runs SYNCHRONOUSLY under a deadline capped at 30 s, the same budget as
``/api/reflectivity/fit``; the slice-2 UI may move long fits onto the job queue.
Validate -> call -> serialize; no business logic here.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Annotated, Any, Literal

import numpy as np
from fastapi import APIRouter, HTTPException, Response
from numpy.typing import NDArray
from pydantic import BaseModel, Field, model_validator

from quantized.calc.fit_peak_range_paths import multi_peak_notes, single_peak_notes
from quantized.calc.peak_align import DEFAULT_MIN_SNR, align_spectra
from quantized.calc.peak_batch import batch_integrate_peaks
from quantized.calc.peak_broad import find_peaks_widening
from quantized.calc.peak_derivative import find_peaks_derivative
from quantized.calc.peak_dips import (
    Direction,
    find_directed,
    fit_directed,
    flip_seeds,
    integrate_directed,
)
from quantized.calc.peak_fit import MODELS, fit_single_peak
from quantized.calc.peak_integrate import integrate_peaks
from quantized.calc.peak_model_fit import fit_peak_model
from quantized.calc.peak_multifit import fit_multi_peak
from quantized.calc.peak_multifit_polish import counts_sigma
from quantized.calc.peak_neighbours import find_peaks_close
from quantized.calc.peak_xrd_drops import report_dropped
from quantized.calc.peaks import find_peaks_robust
from quantized.routes._arrayresults import (
    require_fingerprint,
    resolve_result_or_409,
)
from quantized.routes._datasetrows import XYSource, source_xy
from quantized.routes._errors import CALC_ERRORS, call_calc
from quantized.routes._findresponse import find_response
from quantized.routes._kalines import KaLinesFields
from quantized.routes._offloop import OffloopJSONRoute
from quantized.routes._payload import to_jsonable
from quantized.routes._peakmodel_out import PeakModelFitResponse
from quantized.routes._peakrange import attach_notes

# Models accepted by the simultaneous fit (compositeEval branches).
MULTI_MODELS = ("Lorentzian", "Gaussian", "Pseudo-Voigt", "Split Pearson VII", "TCH-pV")
LINK_MODES = ("None", "Shared FWHM", "Shared FWHM + eta")

# A peak sampled by fewer than four points above half height is kept when its top and
# both neighbours stand this far above the noise; one hot sample has no such neighbours.
SHARP_PEAK_SNR = 10.0

router = APIRouter(prefix="/api/peaks", tags=["peaks"], route_class=OffloopJSONRoute)


class FindPeaksRequest(XYSource):
    # x/y, or a dataset handle + channels + rows (P8): XYSource.
    snr_threshold: float = 5.0
    min_separation: float = 0.0
    max_peaks: int = 50
    max_window_deg: float = 2.0
    min_width_deg: float = 0.01
    max_width_deg: float = Field(0.0, ge=0)  # 0 = automatic (calc.peaks.resolve_max_width)
    min_prominence: float = 0.02
    sensitivity: str = "medium"
    # The detector's internal background (calc.baseline.estimate_background):
    # SNIP (default, MATLAB's) or a robust polynomial, optionally refined.
    bg_method: Literal["snip", "polynomial"] = "snip"
    bg_poly_degree: int = Field(4, ge=0, le=12)
    bg_iterative: bool = False
    # Opt in for XRD searches: generic spectra can contain scientifically
    # meaningful weak local peaks, so the transport default stays compatible.
    strict_prominence: bool = False
    # Finder mode (calc/peak_derivative.py): "residual" is the default finder;
    # "derivative1" = first-derivative zero crossings, "derivative2" =
    # second-derivative minima, both over a Savitzky-Golay window of
    # ``smooth_window`` points (odd >= 5, 0 = automatic).
    finder: Literal["residual", "derivative1", "derivative2"] = "residual"
    smooth_window: int = Field(0, ge=0, le=9999)
    # Spectra: hold peaks apart by the spectrum's own resolution (half the median width found), not
    # 0.5 % of the x range, so a band close beside a stronger one is kept (calc/peak_neighbours.py).
    close_neighbours: bool = False
    # "down": dips, e.g. transmittance bands (calc/peak_dips.py; heights are negative).
    direction: Direction = "up"
    # Opt-in lean response (P4 phase 4, routes/_arrayresults.py): false leaves
    # ``background`` off the wire and returns ``resultId`` (+ ``backgroundDisplay``
    # with ``display_points``); /fit takes the id as ``find_result_id``.
    return_background: bool = True
    display_points: int | None = Field(default=None, ge=16, le=20_000)


@router.post("/find")
def find(req: FindPeaksRequest, response: Response) -> dict[str, Any]:
    """Find peaks in (x, y); returns the peak list + the estimated background."""
    x, y = source_xy(req, response)
    finder: Callable[..., Any]
    widened: list[dict[str, float]] = []
    if req.finder == "residual":
        base = find_peaks_close if req.close_neighbours else find_peaks_robust

        def finder(x: Any, y: Any, **kw: Any) -> Any:
            # an automatic width limit that leaves nothing: once more with a wider one
            return find_peaks_widening(base, x, y, widened, **kw)

        extra: dict[str, Any] = {
            "strict_prominence": req.strict_prominence, "waive_count_snr": SHARP_PEAK_SNR,
        }
    else:
        finder = find_peaks_derivative
        extra = {"order": 1 if req.finder == "derivative1" else 2,
                 "smooth_window": req.smooth_window}
    dropped: list[dict[str, Any]] = []
    if req.finder == "residual":
        extra["dropped"] = dropped  # the candidates a filter removed, reported below
    peaks, background = call_calc(find_directed,
        finder,
        x,
        y,
        req.direction,
        snr_threshold=req.snr_threshold,
        min_separation=req.min_separation,
        max_peaks=req.max_peaks,
        max_window_deg=req.max_window_deg,
        min_width_deg=req.min_width_deg,
        max_width_deg=req.max_width_deg,
        min_prominence=req.min_prominence,
        sensitivity=req.sensitivity,
        bg_method=req.bg_method,
        bg_poly_degree=req.bg_poly_degree,
        bg_iterative=req.bg_iterative,
        **extra,
    )
    body = find_response(
        x, y, peaks, background, return_background=req.return_background,
        display_points=req.display_points,
    )
    if widened:
        body["widenedWidth"] = widened[0]
    # A maximum far above the noise that no peak was made of is told, with the filter's reason
    # ("No peaks found." alone leaves a user with a clear band and no way to act on it).
    rejected = report_dropped(dropped, peaks, [])
    if rejected:
        if req.direction == "down":
            rejected = [{**r, "height": -r["height"]} for r in rejected]  # a dip is negative
        body["rejected"] = to_jsonable(rejected)
    return body


class FitPeakRequest(XYSource, KaLinesFields):
    # x/y, or a dataset handle + channels + rows (P4 phase 3): XYSource.
    x_lo: float
    x_hi: float
    seed_center: float
    seed_fwhm: float | None = None
    model: str = "Lorentzian"
    snip_bg: list[float] | None = None
    # The ``resultId`` of a lean /find (``return_background: false``) run on
    # THESE x and y: its background is used as ``snip_bg`` without the 8 MB
    # per 1M rows re-post. 409 when unknown or computed from other x / y;
    # the client then resends ``snip_bg``. ``snip_bg`` wins when both are sent.
    find_result_id: str | None = None
    # Confine the centre to [x_lo, x_hi] and each width to the window (the
    # "Fit each" path); off keeps the MATLAB-parity unbounded simplex.
    bounded: bool = False
    # A linear background term (bounded fits): a window holding a neighbour's tail is not flat.
    sloped: bool = False
    direction: Direction = "up"


@router.post("/fit")
def fit(req: FitPeakRequest, response: Response) -> dict[str, Any]:
    """Fit one peak in [x_lo, x_hi] to ``model``; returns the fit result dict."""
    if req.model not in MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")
    if req.find_result_id is not None and req.x is None:
        # Two 409s (unknown handle / unknown find id) would be indistinguishable.
        raise HTTPException(status_code=422, detail="find_result_id needs posted x/y")
    x, y = source_xy(req, response)
    snip_bg: Any = req.snip_bg
    if snip_bg is None and req.find_result_id is not None:
        kept = resolve_result_or_409(req.find_result_id, "background")
        require_fingerprint(kept, x, y)
        (snip_bg,) = kept.arrays.values()
    try:
        result = fit_directed(
            fit_single_peak,
            x, y, req.x_lo, req.x_hi,
            direction=req.direction,
            seed_center=req.seed_center,
            seed_fwhm=float("nan") if req.seed_fwhm is None else req.seed_fwhm,
            model=req.model,
            snip_bg=snip_bg,
            bounded=req.bounded,
            ka2=req.spec(),
            sloped=req.sloped,
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    out: dict[str, Any] = to_jsonable(result)
    attach_notes(out, single_peak_notes(out, x, req.x_lo, req.x_hi))  # a note, never a failure
    return out


class PeakSeed(BaseModel):
    center: float
    fwhm: float
    height: float
    eta: float | None = None


class FitMultiPeakRequest(XYSource, KaLinesFields):
    # x/y, or a dataset handle + channels + rows: XYSource.
    peaks: list[PeakSeed]
    model: str = "Lorentzian"
    bg_degree: int = 1
    constrain: bool = False
    link_mode: str = "None"
    # The app's fits polish the MATLAB-parity simplex with bounded least
    # squares and return 1-sigma errors (calc.peak_multifit_polish); False is
    # the bit-for-bit MATLAB onFitSimultaneous result, kept for parity checks.
    polish: bool = True
    # ONE wall-clock budget for the whole request (simplex + both polish
    # starts); on running out the best point is returned with converged=false.
    deadline_s: float = Field(default=10.0, gt=0.0, le=30.0)
    # "counts": weight each point by 1/sqrt(counts) (Poisson). `count_scale` is counts per unit
    # of y (1 for raw counts, the time per point for cps); None = not known, the weights are
    # then relative (1/sqrt(y), floor 1) and the result says so.
    # True: the background degree is chosen from the data and `bg_degree` is ignored.
    bg_auto: bool = False
    weighting: Literal["none", "counts"] = "none"
    count_scale: float | None = Field(default=None, gt=0.0)
    direction: Direction = "up"


@router.post("/fit-multi")
def fit_multi(req: FitMultiPeakRequest, response: Response) -> dict[str, Any]:
    """Fit all ``peaks`` + a polynomial background simultaneously; returns the
    global-fit result (fitted peaks, bg coeffs, R2/rmse)."""
    if req.model not in MULTI_MODELS:
        raise HTTPException(status_code=422, detail=f"unknown model: {req.model}")
    if req.link_mode not in LINK_MODES:
        raise HTTPException(status_code=422, detail=f"unknown link_mode: {req.link_mode}")
    if not req.peaks:
        raise HTTPException(status_code=422, detail="need at least one peak seed")
    seeds = [p.model_dump(exclude_none=True) for p in req.peaks]
    x, y = source_xy(req, response)
    result = call_calc(fit_directed,
        fit_multi_peak, x, y, call_calc(flip_seeds, seeds, req.direction),
        direction=req.direction,
        model=req.model, bg_degree=req.bg_degree,
        constrain=req.constrain, link_mode=req.link_mode, polish=req.polish,
        deadline_s=req.deadline_s, ka2=req.spec(),
        sigma=counts_sigma(y, req.count_scale) if req.weighting == "counts" else None,
        bg_auto=req.bg_auto,
    )
    out: dict[str, Any] = to_jsonable(result)
    out["weighting"] = {"kind": req.weighting, "scaleKnown": req.count_scale is not None}
    attach_notes(out, multi_peak_notes(out, x))
    return out


class IntegrateRequest(BaseModel):
    x: list[float]
    y: list[float]
    regions: list[tuple[float, float]]
    baseline: str = "linear"  # "linear" | "none" | "tangent"
    direction: Direction = "up"


@router.post("/integrate")
def integrate(req: IntegrateRequest) -> dict[str, Any]:
    """Integrate-only peak analysis: area/centroid/FWHM/%-area per region."""
    try:
        return to_jsonable(  # type: ignore[no-any-return]
            integrate_directed(
                integrate_peaks,
                np.asarray(req.x, dtype=float),
                np.asarray(req.y, dtype=float),
                [(float(a), float(b)) for a, b in req.regions],
                baseline=req.baseline, direction=req.direction,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# A null cell is a gap row (JSON has no NaN); the integrator drops it.
_GapColumn = list[float | None]


def _nan_filled(col: _GapColumn) -> NDArray[np.float64]:
    return np.asarray([np.nan if v is None else v for v in col], dtype=float)


class AlignRequest(BaseModel):
    """Measure each spectrum's reference-peak position in ``[lo, hi]`` and the
    X shift that puts it on ``target`` (default: the first spectrum's)."""

    xs: list[_GapColumn]
    ys: list[_GapColumn]
    lo: float
    hi: float
    target: float | None = None
    # Prominence over the window noise a peak needs to be aligned (0 = no check).
    min_snr: float = Field(DEFAULT_MIN_SNR, ge=0, allow_inf_nan=False)
    # Re-centre the window on each spectrum's own peak (opt-in).
    follow: bool = False
    direction: Direction = "up"


@router.post("/align")
def align(req: AlignRequest) -> dict[str, Any]:
    """Zero-shift alignment: positions + X shifts (parabolic top-3 peak fit)."""
    try:
        return to_jsonable(  # type: ignore[no-any-return]
            align_spectra(
                [_nan_filled(g) for g in req.xs],
                [_nan_filled(g) for g in req.ys],
                req.lo, req.hi, target=req.target, min_snr=req.min_snr,
                follow=req.follow, direction=req.direction,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


class BatchIntegrateRequest(BaseModel):
    """``x`` is one grid shared by every spectrum; ``xs`` gives each spectrum
    its own (datasets measured on different grids). Exactly one is required."""

    x: list[float] | None = None
    xs: list[_GapColumn] | None = None
    spectra: list[_GapColumn]  # each the length of its x
    regions: list[tuple[float, float]]
    baseline: str = "linear"
    align: bool = False
    reference: int = 0
    labels: list[str] | None = None
    direction: Direction = "up"

    @model_validator(mode="after")
    def _one_x_source(self) -> BatchIntegrateRequest:
        if (self.x is None) == (self.xs is None):
            raise ValueError("pass exactly one of x or xs")
        return self


@router.post("/integrate-batch")
def integrate_batch(req: BatchIntegrateRequest) -> dict[str, Any]:
    """Integrate fixed regions across a spectra series (optional alignment).

    Returns per-spectrum results + area/centroid/FWHM matrices for trend
    plotting; a failing spectrum is flagged, not fatal."""
    try:
        # A failing spectrum is flagged per row rather than aborting the batch,
        # and the row carries the reason (calc/peak_batch: "region lies outside
        # the data range" and friends) so the user can see WHICH spectrum went
        # wrong and why. Curated ValueError text, not a traceback -- see
        # SECURITY.md.
        # NOTE(codeql py/stack-trace-exposure): reviewed, by design -- SECURITY.md.
        return to_jsonable(  # type: ignore[no-any-return]
            batch_integrate_peaks(
                None if req.x is None else np.asarray(req.x, dtype=float),
                [_nan_filled(s) for s in req.spectra],
                [(float(a), float(b)) for a, b in req.regions],
                baseline=req.baseline, align=req.align,
                reference=req.reference, labels=req.labels,
                xs=None if req.xs is None else [_nan_filled(g) for g in req.xs],
                direction=req.direction,
            )
        )
    except CALC_ERRORS as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


# ── mixed-shape peak model fit (audit P2.4) ──────────────────────────────────

# Cost caps: one evaluation costs ~points x peaks exp() calls and a TRF step
# ~(n_free + 1) evaluations, so a large fit is bounded by the deadline, which
# returns the best point seen (flagged) rather than running on. The 30 s cap
# matches /api/reflectivity/fit (FIT_DEADLINE_S): synchronous fits share one
# worst-case request time until long fits move onto the job queue.
MODEL_FIT_MAX_POINTS = 100_000
MODEL_FIT_MAX_PEAKS = 50
MODEL_FIT_MAX_PARAMETERS = 5 * MODEL_FIT_MAX_PEAKS + 3
MODEL_FIT_MAX_DEADLINE_S = 30.0

FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]
PeakShape = Literal["gaussian", "lorentzian", "pseudo_voigt", "voigt", "split_gaussian",
                    "split_lorentzian", "split_pseudo_voigt", "pearson_vii", "fano",
                    "doniach_sunjic"]
TieOp = Literal["equal", "offset", "ratio", "area_ratio"]
# A null (or non-finite) x / y / y_err entry marks a row the fit drops.
Column = list[float | None]
# Parameter names are ASCII (p0.center, bg.c1), so error text echoing one is too.
_PARAM_NAME = r"^[a-z0-9_.]+$"


class PeakModelParameter(BaseModel):
    """``p{i}.{field}`` (fields by shape: calc/peak_model_shapes.py) or
    ``bg.c{k}``: start ``value``, ``vary``, optional bounds and a ``tie``
    (``tie_op`` equal / offset / ratio / area_ratio with coefficient
    ``tie_coef``, fitted when ``tie_coef_vary``; calc/peak_model.py)."""

    name: str = Field(min_length=1, max_length=32, pattern=_PARAM_NAME)
    value: FiniteFloat
    vary: bool = False
    min: FiniteFloat | None = None
    max: FiniteFloat | None = None
    tie: str | None = Field(default=None, max_length=32, pattern=r"^[a-z0-9_.]*$")
    tie_op: TieOp | None = None
    tie_coef: FiniteFloat | None = None
    tie_coef_vary: bool = False


class PeakModelProblem(BaseModel):
    """The fit problem itself - data, shapes, background, parameter table.
    Shared by ``/model-fit`` and each ``/model-fit-batch`` item
    (routes/peaks_batch.py), so the two can never drift apart."""

    x: Column = Field(min_length=2, max_length=MODEL_FIT_MAX_POINTS)
    y: Column = Field(min_length=2, max_length=MODEL_FIT_MAX_POINTS)
    y_err: Column | None = Field(default=None, max_length=MODEL_FIT_MAX_POINTS)
    shapes: list[PeakShape] = Field(min_length=1, max_length=MODEL_FIT_MAX_PEAKS)
    background: Literal["none", "constant", "linear", "quadratic"] = "linear"
    parameters: list[PeakModelParameter] = Field(
        min_length=1, max_length=MODEL_FIT_MAX_PARAMETERS)
    bg_x_ref: FiniteFloat | None = None
    # "down": the heights are dips (negative); the fit itself is sign-free.
    direction: Direction = "up"

    def calc_kwargs(self) -> dict[str, Any]:
        """The problem as ``fit_peak_model``'s inputs (null rows -> NaN)."""
        return {
            "x": _column(self.x), "y": _column(self.y), "y_err": _column(self.y_err),
            "shapes": list(self.shapes), "background": self.background,
            "parameters": [p.model_dump() for p in self.parameters], "bg_x_ref": self.bg_x_ref,
            "direction": self.direction,
        }


class PeakModelFitRequest(PeakModelProblem):
    x_min: FiniteFloat | None = None
    x_max: FiniteFloat | None = None
    max_nfev: int = Field(default=1000, ge=1, le=10_000)
    deadline_s: float = Field(default=10.0, gt=0.0, le=MODEL_FIT_MAX_DEADLINE_S)


def _column(values: Column | None) -> list[float] | None:
    if values is None:
        return None
    return [float("nan") if v is None else v for v in values]


@router.post("/model-fit", response_model=PeakModelFitResponse)
def model_fit(req: PeakModelFitRequest) -> dict[str, Any]:
    """Fit mixed-shape peaks + a polynomial background with per-parameter
    start/vary/bounds/ties; returns parameters, derived peaks, metrics,
    curves and warnings."""
    k = req.calc_kwargs()
    out = call_calc(fit_peak_model,
        k["x"], k["y"], k["shapes"], k["parameters"],
        background=k["background"], y_err=k["y_err"],
        x_min=req.x_min, x_max=req.x_max, bg_x_ref=k["bg_x_ref"], direction=k["direction"],
        max_nfev=req.max_nfev, deadline_s=req.deadline_s,
    )
    result: dict[str, Any] = to_jsonable(out)
    return result
