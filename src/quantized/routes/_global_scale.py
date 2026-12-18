"""Absolute-sigma parameter errors for a weighted global fit.

``global_curve_fit`` always scales the covariance by the reduced chi-square
(``curve_fit(..., absolute_sigma=False)``, Origin's "Scale Error with
sqrt(Reduced Chi-Sqr)"). With scaling off and a bound uncertainty the errors
are the unscaled ones (``absolute_sigma=True``): every covariance entry is
``s2`` times the unscaled one, so dividing the errors by ``sqrt(chiSqRed)`` (the
covariance by ``chiSqRed``) is exact. An unweighted fit has no other variance
estimate, so it stays scaled, as in ``calc.fitting``.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np


def _scaled(value: Any, factor: float) -> Any:
    if isinstance(value, list):
        return [_scaled(v, factor) for v in value]
    if isinstance(value, int | float | np.floating):
        return float(value) * factor
    return value


def absolute_sigma(fit: dict[str, Any], weighted: bool, scale_errors: bool) -> None:
    """Rewrite ``fit``'s errors and covariance as absolute sigma, in place."""
    if scale_errors or not weighted:
        return
    s2 = fit.get("chiSqRed")
    if not isinstance(s2, int | float) or not math.isfinite(s2) or s2 <= 0:
        return
    f = 1.0 / math.sqrt(float(s2))
    for key in ("errors", "errorsJtj", "errorsHessian"):
        if key in fit:
            fit[key] = _scaled(fit[key], f)
    for grp in fit.get("shared", []):
        for key in ("error", "errorJtj", "errorHessian"):
            if key in grp:
                grp[key] = _scaled(grp[key], f)
    if fit.get("covar") is not None:
        fit["covar"] = np.asarray(fit["covar"], dtype=float) * f * f
