"""Request and response models for ``/api/reflectivity`` fit routes.

Split from ``routes/reflectivity.py`` (500-line ceiling). The response models
declare only what the reflectometry workspace reads; ``extra="allow"`` keeps every
other field of ``calc.refl_fit``'s dict flowing through unchanged.

``ReflFitParameter.expr`` (derived parameters, ``calc.refl_expr``) and
``ReflFitChannel.stack`` (which sample a curve belongs to, ``calc.refl_sets``) are
checked by the calc layer; its ``ValueError`` is the 422.
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field

from quantized.calc.refl_graded import MAX_KNOTS, MAX_SLICES
from quantized.calc.refl_multistart import MAX_STARTS
from quantized.calc.refl_repeat import MAX_BLOCKS, MAX_COUNT

# 600: a refl1d slab table of ~90 layers is 5 fields a layer (loaded from the fit window).
FIT_MAX_POINTS = 20_000
FIT_MAX_PARAMETERS = 600
FIT_MAX_CHANNELS = 32  # up to 8 data sets x 4 cross sections
FIT_MAX_GRADED = 16  # graded (spline) layers per model; each is `slices` rows

FiniteFloat = Annotated[float, Field(allow_inf_nan=False)]
PositiveFloat = Annotated[float, Field(gt=0.0, allow_inf_nan=False)]
NonNegativeFloat = Annotated[float, Field(ge=0.0, allow_inf_nan=False)]

class ReflFitParameter(BaseModel):
    """One model parameter: ``L{i}.{thickness|sld|isld|roughness|msld}``,
    ``scale``, ``background`` or a per-channel scale/background name; for a second stack
    ``B.L{i}.{field}``, ``mix.fraction`` and, for a magnetic domain, ``mix.moment_scale``
    (-1 to 1) and ``mix.moment_angle`` (-90 to 90 degrees from the field)
    (``calc.refl_mixture``)."""

    name: str = Field(min_length=1, max_length=64)
    value: FiniteFloat
    vary: bool = False
    min: FiniteFloat | None = None
    max: FiniteFloat | None = None
    tie: str | None = Field(default=None, max_length=64)
    # A derived parameter: a safe arithmetic expression of other parameters
    # (calc.refl_expr). Not together with ``tie`` or ``vary``.
    expr: str | None = Field(default=None, max_length=200)


class ReflFitChannel(BaseModel):
    """One measured curve (one cross section of one data set). ``dq`` is a per-point 1-sigma
    resolution unless ``dq_is_fwhm``; ``resolution`` is a constant 1-sigma dQ/Q, used instead of
    ``dq`` (never together)."""

    q: list[FiniteFloat] = Field(min_length=2, max_length=FIT_MAX_POINTS)
    r: list[FiniteFloat] = Field(min_length=2, max_length=FIT_MAX_POINTS)
    dr: list[FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_POINTS)
    dq: list[FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_POINTS)
    dq_is_fwhm: bool = False
    resolution: float | None = Field(default=None, ge=0.0, le=0.5, allow_inf_nan=False)
    spin: Literal["+", "-", "+-", "-+"] | None = None
    q_min: FiniteFloat | None = None
    q_max: FiniteFloat | None = None
    scale: str = Field(default="scale", max_length=64)
    background: str = Field(default="background", max_length=64)
    label: str | None = Field(default=None, max_length=120)
    # Which sample's layer stack this curve is fitted against: None = the primary
    # (S1); "S2".."S8" read params ``S{k}.L{i}.{field}``, else the first sample's.
    stack: str | None = Field(default=None, pattern=r"^S[2-8]$")
    # Instrument values of this data set (calc.refl_instrument), named like scale and background:
    # parameters in degrees, the angle offset and the sample broadening (FWHM). They need the
    # wavelength (angstrom) and, for the broadening, the beam's angular divergence (FWHM,
    # degrees), one number or one per point; without them the parameters are refused.
    theta_offset: str = Field(default="theta_offset", max_length=64)
    sample_broadening: str = Field(default="sample_broadening", max_length=64)
    wavelength: PositiveFloat | Annotated[list[PositiveFloat], Field(
        max_length=FIT_MAX_POINTS)] | None = None
    angular_divergence: NonNegativeFloat | Annotated[list[NonNegativeFloat], Field(
        max_length=FIT_MAX_POINTS)] | None = None
    # "data_points": the way refl1d smears, the curve at the data points joined by lines
    # (calc.refl_smear). For comparing with refl1d only; not offered in the app.
    smearing: Literal["fine", "data_points"] = "fine"


class ReflGradedLayer(BaseModel):
    """A graded (spline) film layer whose knots ``L{layer}.knot{j}.sld`` (and
    optionally ``.isld``) are fit parameters (``calc.refl_graded``).
    ``positions`` are the knots' depths as fractions of the layer thickness
    (default evenly spaced); ``slices`` is the fixed slab count (default ~2 Å
    per slab at the starting thickness)."""

    layer: int = Field(ge=1, le=FIT_MAX_PARAMETERS)
    positions: list[FiniteFloat] | None = Field(default=None, min_length=2, max_length=MAX_KNOTS)
    method: Literal["pchip", "spline", "makima", "linear"] = "pchip"
    slices: int | None = Field(default=None, ge=1, le=MAX_SLICES)


class ReflRepeat(BaseModel):
    """A repeat block (``calc.refl_repeat``): film layers ``first..last`` written ``count``
    times. Parameters stay one per listed layer; the block's own top roughness is the optional
    parameter ``repeat{k}.top_roughness`` (``B.repeat{k}...`` for ``stack`` "B", the second
    stack of a mixture). Optional parameters ``repeat{k}.thickness_drift`` and
    ``repeat{k}.roughness_drift`` let the periods change from the first to the last
    (``calc.refl_drift``)."""

    first: int = Field(ge=0, le=FIT_MAX_PARAMETERS)
    last: int = Field(ge=0, le=FIT_MAX_PARAMETERS)
    count: int = Field(ge=1, le=MAX_COUNT)
    stack: Literal["A", "B"] = "A"


class ReflFitRequest(BaseModel):
    parameters: list[ReflFitParameter] = Field(min_length=1, max_length=FIT_MAX_PARAMETERS)
    channels: list[ReflFitChannel] = Field(min_length=1, max_length=FIT_MAX_CHANNELS)
    weighting: Literal["dr", "log"] = "dr"
    max_nfev: int = Field(default=200, ge=1, le=2000)
    graded: list[ReflGradedLayer] = Field(default_factory=list, max_length=FIT_MAX_GRADED)
    repeats: list[ReflRepeat] = Field(default_factory=list, max_length=MAX_BLOCKS)
    # 1 = the single local fit (the default). More = "try several starting
    # points": the user's start plus seeded, bounded ones (calc.refl_multistart).
    starts: int = Field(default=1, ge=1, le=MAX_STARTS)
    seed: int = Field(default=0, ge=0, le=2**32 - 1)
    # Options (calc.refl_strategy); off for API callers, while the fit window sends the fringe
    # seed by default (owner decision 2026-12-20). Fringe seeding starts the film
    # thickness from the Kiessig fringes; global search is differential evolution
    # with a fixed seed. Job only; not together with several starts or each other.
    seed_from_fringes: bool = False
    global_search: bool = False



class ReflDreamRequest(BaseModel):
    """A completed fit's parameters and channels (as sent to /fit), the fitted
    values to start the population about, and the sampling budget. ``pop`` is
    chains per free parameter; ``burn`` and the kept length are generations;
    ``seed`` makes the run reproducible."""

    parameters: list[ReflFitParameter] = Field(min_length=1, max_length=FIT_MAX_PARAMETERS)
    channels: list[ReflFitChannel] = Field(min_length=1, max_length=FIT_MAX_CHANNELS)
    weighting: Literal["dr", "log"] = "dr"
    centre: dict[str, FiniteFloat] | None = Field(default=None, max_length=FIT_MAX_PARAMETERS)
    #: The saved fit's chi-squared: the model rebuilt here must give it at ``centre`` (1e-3).
    expect_chi2: FiniteFloat | None = Field(default=None, gt=0)
    samples: int = Field(default=10_000, ge=100, le=200_000)
    burn: int = Field(default=100, ge=0, le=5_000)
    pop: int = Field(default=10, ge=1, le=20)
    thin: int = Field(default=1, ge=1, le=100)
    seed: int | None = Field(default=None, ge=0, le=2**32 - 1)
    band_draws: int = Field(default=200, ge=10, le=1_000)
    graded: list[ReflGradedLayer] = Field(default_factory=list, max_length=FIT_MAX_GRADED)
    repeats: list[ReflRepeat] = Field(default_factory=list, max_length=MAX_BLOCKS)
    # The sampler: DREAM (the default), "importance" (importance sampling about the fit, checked
    # by Pareto k; ``samples`` caps the model evaluations; where it does not describe the
    # posterior NUTS or DREAM runs instead and the result says so: calc.refl_posterior_is),
    # or NUTS, a gradient sampler (calc.refl_posterior_nuts):
    # then ``samples`` is the total number of draws over ``chains`` chains after ``warmup``
    # iterations each; ``pop``, ``burn`` and ``thin`` are DREAM's and are used only if a model
    # without an exact gradient falls back to it (the result says so).
    method: Literal["dream", "nuts", "importance"] = "dream"
    chains: int = Field(default=4, ge=2, le=16)
    warmup: int = Field(default=500, ge=0, le=5_000)


# ── responses (declared for the schema; the routes still return calc's dict) ──


class ReflFitCurveOut(BaseModel):
    model_config = ConfigDict(extra="allow")

    set: str | None = None  # sample id, "S1".."S8"
    chi2: float | None = None  # this curve's share (dr weighting only)
    n_points: int | None = None
    label: str | None = None
    spin: str | None = None
    q: list[float] = []
    r: list[float] = []
    dr: list[float] | None = None
    model: list[float] = []
    residual: list[float] = []


class ReflSetOut(BaseModel):
    """One data set's share of the objective (``calc.refl_outputs.set_records``): ``chi2`` and
    ``reduced_chi2`` (= chi2 / n_points) for dr weighting, ``sum_sq_log`` and
    ``reduced_sum_sq_log`` for log."""

    set: str  # "S1".."S8"
    n_points: int
    chi2: float | None = None
    reduced_chi2: float | None = None
    sum_sq_log: float | None = None
    reduced_sum_sq_log: float | None = None


class ReflFitProfileOut(BaseModel):
    model_config = ConfigDict(extra="allow")

    set: str | None = None
    spin: str | None = None


class ReflMagneticProfileOut(BaseModel):
    """Tilted or spin-flip models only: nuclear SLD, magnetic SLD and the magnetisation angle
    (degrees from the guide field, null where a layer is not magnetic) against depth."""

    set: str
    stack: str | None = None  # a mixture of two stacks: "stack 1 · 70.0 %", "stack 2 · 30.0 %"
    z: list[float]
    nuclear: list[float]
    magnetic: list[float]
    angle: list[float | None]


class ReflFitParameterOut(BaseModel):
    model_config = ConfigDict(extra="allow")

    name: str
    value: float
    stderr: float | None = None  # the covariance scaled by the reduced chi-squared (lmfit)
    # the same covariance NOT scaled, which is what refl1d and bumps report; None where stderr is
    stderr_unscaled: float | None = None
    vary: bool = False
    derived: bool | None = None  # True: computed from `expr`, no error bar
    expr: str | None = None


class ReflFitResponse(BaseModel):
    model_config = ConfigDict(extra="allow")

    parameters: list[ReflFitParameterOut]
    curves: list[ReflFitCurveOut]
    sets: list[ReflSetOut] | None = None  # per data set; fit and evaluation results
    sld_profiles: list[ReflFitProfileOut]
    sld_bands: list[ReflFitProfileOut] | None = None  # DREAM results only
    magnetic_profiles: list[ReflMagneticProfileOut] | None = None  # tilted / spin-flip models only
    chi2: float | None = None
    n_points: int | None = None
    n_free: int | None = None
    success: bool | None = None
    warnings: list[str] = []

