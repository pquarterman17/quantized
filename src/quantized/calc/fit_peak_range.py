"""Report a peak fit whose peak is not where the data are.

Pure calc layer. A least-squares fit can "succeed" on data it does not describe:
a Gaussian fitted to a straight line settles on a centre far outside the x range
(centre 343 for data spanning 0 to 10, R² near 1 because a huge, wide Gaussian
tail looks like a line). The numbers are an extrapolation, not a measurement.

:func:`flag_peak_off_range` is the one predicate, same mechanism as
``fit_collapse.flag_pole_collapse``: when the fitted centre lies outside the x
range that was fitted, or the fitted full width exceeds that range, ``exitFlag``
becomes 0 and ``warnings`` says why. The parameters never change and only
single-peak models whose centre/width parameters are named are judged (a model
with several centres, or with names this module does not know, is left alone).
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_models import FIT_MODELS

__all__ = ["flag_peak_off_range"]

_CENTRES = ("μ", "x₀", "xc")
# parameter name -> factor to a full width (sigma -> FWHM, half-width gamma -> 2 gamma)
_WIDTHS = {"σ": 2.3548200450309493, "γ": 2.0, "w": 1.0, "wG": 1.0, "wL": 1.0}


def flag_peak_off_range(model: str, result: dict[str, Any], x: ArrayLike) -> dict[str, Any]:
    """``result`` with ``exitFlag`` 0 and a warning when the fitted peak is off the data."""
    spec = FIT_MODELS.get(model)
    xs = np.asarray(x, dtype=float)
    xs = xs[np.isfinite(xs)]
    if spec is None or xs.size < 2:
        return result
    names = list(spec["paramNames"])
    centres = [i for i, n in enumerate(names) if n in _CENTRES]
    if len(centres) != 1:
        return result
    params = [float(v) for v in result.get("params", [])]
    if len(params) != len(names):
        return result
    lo, hi = float(xs.min()), float(xs.max())
    span = hi - lo
    if span <= 0:
        return result
    notes: list[str] = []
    c = params[centres[0]]
    if not lo <= c <= hi:
        notes.append(
            f"the fitted peak centre {names[centres[0]]} = {c:.4g} lies outside the fitted x range "
            f"{lo:.4g} to {hi:.4g}, so the data do not contain this peak"
        )
    for i, n in enumerate(names):
        if n in _WIDTHS and abs(params[i]) * _WIDTHS[n] > span:
            notes.append(
                f"the fitted width {n} = {params[i]:.4g} "
                f"(full width {abs(params[i]) * _WIDTHS[n]:.4g}) "
                f"is wider than the fitted x range ({span:.4g})"
            )
            break
    if notes:
        result["exitFlag"] = 0
        result["warnings"] = [
            *result["warnings"],
            "; ".join(notes) + ": the numbers are an extrapolation, not a measured peak",
        ]
    return result
