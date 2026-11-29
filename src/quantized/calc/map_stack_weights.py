"""Per-pixel weights for a map-stack fit (``calc/map_stack_fit``).

A weighted stack fit carries one *error map* per layer: either the 1-sigma error
of each pixel (``"sigma"``, weight ``1/sigma**2``, the convention of every other
fit entry point, ``calc.fitting.weights_from_dy``) or the least-squares weight
itself (``"inv_var"``, used as given). The fit is then ``scipy.optimize.curve_fit``
with ``sigma`` and the default ``absolute_sigma=False``: parameter errors are
scaled by the reduced chi-square, as in the unweighted run.

**Fail closed.** The error maps must sit on the value maps' grid (shape and axis
coordinates; their value unit is their own, so it is not compared). A pixel whose
value is finite but whose error is missing, zero, negative or non-finite is NOT
silently dropped from its curve: it is a failed pixel (NaN in every output,
counted with the reason). A layer whose VALUE is non-finite is left out as in the
unweighted fit, whatever its error. Pure layer.
"""

from __future__ import annotations

from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.calc.map_ops import MapGrid

__all__ = ["WEIGHT_MODES", "WEIGHT_PROBLEM", "check_weight_grids", "weight_stack"]

WEIGHT_MODES = ("none", "sigma", "inv_var")
WEIGHT_PROBLEM = "a layer has a missing, zero or negative error, so its weight is undefined"


def _same_axis(a: NDArray[np.float64], b: NDArray[np.float64]) -> bool:
    if a.shape != b.shape:
        return False
    pitch = float(np.median(np.diff(a))) if a.size > 1 else 1.0
    return bool(np.all(np.abs(a - b) <= 1e-6 * abs(pitch)))


def check_weight_grids(
    grids: Sequence[MapGrid], errors: Sequence[MapGrid] | None, mode: str
) -> None:
    """Refuse an unknown mode, a missing or surplus error stack, or a grid mismatch."""
    if mode not in WEIGHT_MODES:
        raise ValueError(f"weight_mode must be one of {WEIGHT_MODES}, got {mode!r}")
    if mode == "none":
        if errors:
            raise ValueError("error maps were given but the weighting is off")
        return
    if not errors:
        raise ValueError(f"weighting by {mode} needs one error map per layer")
    if len(errors) != len(grids):
        raise ValueError(f"{len(grids)} layers need {len(grids)} error maps; got {len(errors)}")
    first = grids[0]
    for k, e in enumerate(errors, start=1):
        if not (_same_axis(e.x, first.x) and _same_axis(e.y, first.y)):
            raise ValueError(
                f"error map {k} is on a different grid than the value maps "
                f"({len(e.x)} x {len(e.y)} against {len(first.x)} x {len(first.y)}); "
                "crop or regrid it first"
            )


def weight_stack(errors: Sequence[MapGrid], mode: str) -> NDArray[np.float64]:
    """``(L, ny, nx)`` least-squares weights; NaN where the weight is undefined."""
    e = np.stack([np.asarray(g.z, dtype=float) for g in errors])
    with np.errstate(over="ignore", invalid="ignore", divide="ignore"):
        w = 1.0 / e**2 if mode == "sigma" else e.copy()
    bad = ~np.isfinite(w) | (w <= 0.0) | ~np.isfinite(e) | (e <= 0.0)
    w[bad] = np.nan
    return np.asarray(w, dtype=float)
