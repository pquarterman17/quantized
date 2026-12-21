"""Small-angle scattering form-factor models for the Curve Fit list (category "SANS").

``x`` is Q in 1/Å and the lengths are in Å; ``I`` comes out in 1/cm. Not
smeared here (the Small-angle scattering window smears them). Registered with
``scan=False``: they are fitted by name, never in the default scan.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray

from .fit_models import register_model
from .sans_form_factors import cylinder_intensity, shell_intensity, sphere_intensity

_INF = float("inf")
Arr = NDArray[np.float64]


def _sphere(x: Arr, p: Arr) -> Arr:
    return sphere_intensity(x, p[0], p[1], p[2], p[3], p[4])


def _shell(x: Arr, p: Arr) -> Arr:
    return shell_intensity(x, p[0], p[1], p[2], p[3], p[4], p[5])


def _cylinder(x: Arr, p: Arr) -> Arr:
    return cylinder_intensity(x, p[0], p[1], p[2], p[3], p[4])


def _reg(
    name: str,
    fcn: Any,
    names: list[str],
    p0: list[float],
    lb: list[float],
    ub: list[float],
    hard: tuple[int, ...],
    hold: tuple[int, ...],
    note: str,
) -> None:
    register_model(
        name, "SANS", fcn, names, p0, lb, ub, hard=hard, scan=False, hold=hold, note=note
    )


_WHY = (
    "Only scale times contrast squared is in the data, so the scale and the contrast cannot "
    "both be fitted. The contrast is held at the value shown; the scale is then the volume "
    "fraction only if that contrast is right. Q must be in 1/Å. Curve fit does not smear by the "
    "instrument resolution; fit it in Small-angle scattering to include it."
)

_reg(
    "SANS sphere",
    _sphere,
    [
        "scale (volume fraction)",
        "radius (Å)",
        "contrast (1e-6 Å⁻²)",
        "radius spread (σ/R)",
        "background (cm⁻¹)",
    ],
    [0.01, 50.0, 3.0, 0.0, 0.0],
    [0, 0, -_INF, 0, -_INF],
    [_INF, _INF, _INF, 0.5, _INF],
    (1, 3),
    (2, 3),
    _WHY + " The radius spread is held at 0 (one size); free it to fit a size distribution.",
)
_reg(
    "SANS spherical shell",
    _shell,
    [
        "scale (volume fraction)",
        "core radius (Å)",
        "shell thickness (Å)",
        "core contrast (1e-6 Å⁻²)",
        "shell contrast (1e-6 Å⁻²)",
        "background (cm⁻¹)",
    ],
    [0.01, 40.0, 10.0, 0.0, 3.0, 0.0],
    [0, 0, 0, -_INF, -_INF, -_INF],
    [_INF] * 6,
    (1, 2),
    (3, 4),
    _WHY
    + " Both contrasts are held (core 0 makes a hollow shell); free one only with the scale held.",
)
_reg(
    "SANS cylinder",
    _cylinder,
    [
        "scale (volume fraction)",
        "radius (Å)",
        "length (Å)",
        "contrast (1e-6 Å⁻²)",
        "background (cm⁻¹)",
    ],
    [0.01, 20.0, 200.0, 3.0, 0.0],
    [0, 0, 0, -_INF, -_INF],
    [_INF] * 5,
    (1, 2),
    (3,),
    _WHY,
)
