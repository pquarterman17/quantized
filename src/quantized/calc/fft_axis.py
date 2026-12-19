"""The x axis of an FFT-thickness run: what it is, and what thicknesses it can see.

An FFT thickness needs the scan on a Q axis (1/Angstrom). A scan is given
either as 2-theta in degrees (converted with the wavelength) or already as Q,
in 1/Angstrom or 1/nm. Reading a Q axis as 2-theta degrees returned a plausible,
wrong thickness with no warning (a 15 nm film reported as 27.92 nm), so the
axis is named by the caller and anything else is refused with a reason.

The limits: a fringe of thickness t repeats every 2*pi/t in Q. The Q range
must hold at least one period (t >= 2*pi/Q_range) and the step must sample it
at least twice per period (t <= pi/dQ).
"""

from __future__ import annotations

import math
from typing import Any, Literal, get_args

import numpy as np
from numpy.typing import NDArray

__all__ = [
    "XAxis",
    "X_AXES",
    "axis_range_scale",
    "axis_to_q",
    "check_thickness_limits",
    "thickness_limits_nm",
]

XAxis = Literal["two_theta_deg", "q_inv_angstrom", "q_inv_nm"]
X_AXES: tuple[str, ...] = get_args(XAxis)

_UNIT_NAMES = {
    "two_theta_deg": "2-theta in degrees",
    "q_inv_angstrom": "Q in 1/Angstrom",
    "q_inv_nm": "Q in 1/nm",
}


def _check_axis(x_axis: str) -> None:
    if x_axis not in X_AXES:
        raise ValueError(
            f"x_axis must be one of {X_AXES} (got {x_axis!r}): this tool reads the "
            "x axis as 2-theta in degrees or as Q in 1/Angstrom or 1/nm and "
            "refuses any other or unknown axis."
        )


def axis_range_scale(x_axis: str) -> float:
    """Factor taking a value on this axis to the axis the maths runs on
    (degrees stay degrees; Q in 1/nm becomes 1/Angstrom)."""
    _check_axis(x_axis)
    return 0.1 if x_axis == "q_inv_nm" else 1.0


def axis_to_q(
    x: NDArray[np.float64], x_axis: str, wavelength_a: float | None
) -> NDArray[np.float64]:
    """Q in 1/Angstrom for x on the named axis. Raises ValueError with a plain
    reason when the values cannot be that axis."""
    _check_axis(x_axis)
    if not np.all(np.isfinite(x)):
        raise ValueError("the x axis has blank or non-finite values; nothing was computed")
    lo, hi = float(x.min()), float(x.max())
    if x_axis == "two_theta_deg":
        if wavelength_a is None or not math.isfinite(wavelength_a) or wavelength_a <= 0:
            raise ValueError("wavelength_a must be positive and finite for a 2-theta axis")
        if lo < 0 or hi >= 180:
            raise ValueError(
                f"x runs {lo:g} to {hi:g}, outside 0-180 degrees: this is not a 2-theta "
                "axis in degrees. If it is Q, say so (1/Angstrom or 1/nm)."
            )
        return np.asarray(
            (4.0 * math.pi / wavelength_a) * np.sin(x / 2.0 * math.pi / 180.0), dtype=float
        )
    if lo < 0:
        raise ValueError(f"x runs {lo:g} to {hi:g}: Q cannot be negative; nothing was computed")
    return np.asarray(x * axis_range_scale(x_axis), dtype=float)


def thickness_limits_nm(q_sorted: NDArray[np.float64]) -> tuple[float, float]:
    """(smallest, largest) thickness in nm the sampled Q grid can resolve:
    2*pi/Q_range and pi/dQ (dQ = the median raw step, the sampling the data
    really has; resampling onto a finer grid adds no information)."""
    span = float(q_sorted[-1] - q_sorted[0])
    steps = np.diff(q_sorted)
    steps = steps[steps > 0]
    if span <= 0 or steps.size == 0:
        raise ValueError("the selected Q range has no extent; nothing was computed")
    dq = float(np.median(steps))
    return 2.0 * math.pi / span / 10.0, math.pi / dq / 10.0


def check_thickness_limits(t_nm: float, q_sorted: NDArray[np.float64], what: str) -> dict[str, Any]:
    """The limits as result fields; raises ValueError when ``t_nm`` is outside
    them (such a peak is spectral leakage or an alias, not a thickness)."""
    lo, hi = thickness_limits_nm(q_sorted)
    if t_nm < lo:
        raise ValueError(
            f"{what} {t_nm:.3g} nm is below the Q-range resolution 2*pi/Q_range = {lo:.3g} nm: "
            "less than one fringe period fits in the selected range. Widen the range or "
            "use data to higher Q; nothing was reported."
        )
    if t_nm > hi:
        raise ValueError(
            f"{what} {t_nm:.3g} nm is above what the Q step can resolve, pi/dQ = {hi:.3g} nm: "
            "the fringes are sampled less than twice per period and the peak is an alias. "
            "nothing was reported."
        )
    return {"min_resolvable_nm": lo, "max_resolvable_nm": hi}
