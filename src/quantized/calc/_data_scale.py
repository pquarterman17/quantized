"""Fit Y in units of its own size, so a peak fit does not depend on Y's unit. Pure calc layer.

scipy's ``least_squares`` compares its gradient with an absolute tolerance, and the
Nelder-Mead ``xatol``/``fatol`` are absolute too: with Y in small units (emu, A, F)
the start values pass as a converged fit (audit 2026-12-26, A1; same family as BUG-047).
The peak callers divide Y by :func:`data_scale` and multiply the results back. The
scale is a power of two, so both steps are exact.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["data_scale", "rescale_multi_peak"]


def data_scale(y: NDArray[np.float64]) -> float:
    """The power of two at or below the spread of ``y`` (its largest magnitude if
    ``y`` is constant; 1 if that is zero or not finite)."""
    if not y.size:
        return 1.0
    size = float(np.ptp(y)) or float(np.max(np.abs(y)))
    if not (math.isfinite(size) and size > 0.0):
        return 1.0
    return math.ldexp(1.0, math.frexp(size)[1] - 1)


_IN_Y_UNITS = ("height", "bg", "area", "heightErr", "areaErr")


def rescale_multi_peak(result: dict[str, Any], unit: float) -> dict[str, Any]:
    """A ``fit_multi_peak`` result fitted to ``y / unit``, back in the units of ``y``."""

    def times(v: float | None) -> float | None:
        return None if v is None else v * unit

    out = dict(result)
    out["peaks"] = [
        {k: times(v) if k in _IN_Y_UNITS else v for k, v in pk.items()} for pk in out["peaks"]
    ]
    for key in ("bgCoeffs", "bgCoeffsScaled"):
        if key in out:
            out[key] = [c * unit for c in out[key]]
    for key in ("rmse", "noiseSigma"):
        if key in out:
            out[key] = times(out[key])
    params = list(out["params"])
    n_bg = len(out["bgCoeffs"])
    n_per_peak = (len(params) - n_bg) // out["nPeaks"]
    for i in range(len(params)):
        if i >= len(params) - n_bg or i % n_per_peak == 0:
            params[i] *= unit
    out["params"] = params
    return out
