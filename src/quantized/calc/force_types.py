"""The settings, the working state and the result of a force-curve analysis. Pure."""

from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np
from numpy.typing import NDArray

from quantized.calc.force_baseline import Baseline
from quantized.calc.force_contact import Contact, ContactSlope
from quantized.calc.force_prepare import Prepared

__all__ = ["BranchOut", "Ctx", "ForceResult", "ForceSettings", "Quantity", "quantity"]


@dataclass(frozen=True)
class ForceSettings:
    """What the user can set or override; every default is "work it out and say how"."""

    z_unit: str = "nm"
    defl_unit: str = "V"
    spring_constant: float | None = None  # N/m
    spring_source: str = ""
    sensitivity: float | None = None  # nm/V
    sensitivity_source: str = ""
    sensitivity_from_contact: bool = False  # only when the user asks, for a hard sample
    z_direction: str = "auto"  # auto | toward | away
    baseline: str = "auto"  # auto | window | off
    baseline_window: tuple[float, float] | None = None  # Z range, nm
    baseline_wave: str = "auto"  # auto (tilt + sine when the line fails) | off (line only)
    contact: str = "crossing"  # crossing | line | typed | fit
    contact_z: float | None = None  # nm
    time_ordered: bool = True
    model: str = "none"  # none | hertz | dmt (Hertz + adhesion) | sneddon
    tip_radius_nm: float | None = None
    half_angle_deg: float | None = None
    poisson: float | None = None
    fit_max_indent_nm: float | None = None


@dataclass(frozen=True)
class Quantity:
    """One reported number: value and error (None = not available, then ``note``
    says why), its unit and where it came from."""

    value: float | None
    error: float | None
    unit: str
    source: str = ""
    note: str = ""


def quantity(
    value: float | None, error: float | None, unit: str, source: str = "", note: str = ""
) -> Quantity:
    ok = value is not None and np.isfinite(value)
    return Quantity(
        float(value) if ok and value is not None else None,
        float(error) if ok and error is not None and np.isfinite(error) else None,
        unit,
        source,
        note,
    )


@dataclass(frozen=True)
class BranchOut:
    name: str
    z: NDArray[np.float64]
    u: NDArray[np.float64]
    baseline: NDArray[np.float64]
    sep: NDArray[np.float64] | None
    force: NDArray[np.float64] | None
    baseline_z: tuple[float, float] | None
    n_dropped: int = 0


@dataclass(frozen=True)
class ForceResult:
    unit: str
    branches: tuple[BranchOut, ...]
    q: dict[str, Quantity]
    z_direction: str
    notes: tuple[str, ...]
    warnings: tuple[str, ...]
    noise: float | None
    noise_unit: str
    events: int = 0
    checks: dict[str, float] = field(default_factory=dict)


@dataclass
class Ctx:
    """Working state shared by the stages of one analysis (mutable, never returned)."""

    st: ForceSettings
    prep: Prepared
    s: int
    unit: str
    notes: list[str] = field(default_factory=list)
    warns: list[str] = field(default_factory=list)
    q: dict[str, Quantity] = field(default_factory=dict)
    checks: dict[str, float] = field(default_factory=dict)
    ff: dict[str, tuple[NDArray[np.float64], NDArray[np.float64]]] = field(default_factory=dict)
    bl: dict[str, Baseline] = field(default_factory=dict)
    shared: set[str] = field(default_factory=set)
    d_rel: dict[str, NDArray[np.float64]] = field(default_factory=dict)
    base_curve: dict[str, NDArray[np.float64]] = field(default_factory=dict)
    sigma: float = 0.0
    wave: float = 0.0
    contact: Contact | None = None
    slope: ContactSlope | None = None
    foot: float | None = None
    nm_per_u: float | None = None
    nN_per_u: float | None = None
    sens_q: Quantity | None = None
    events: int = 0
