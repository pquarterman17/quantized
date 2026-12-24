"""Report a fit whose poles collapsed onto each other as not converged.

Pure calc layer. A model with two or more pole parameters (``Dhyperbl``'s
``P2`` and ``P4``, kinds ``wpole``/``shpole``/``kpole`` in
``fit_models_origin_dsl``) can end on a degenerate corner: both poles at one
place and one amplitude near zero. That corner fits a single pole well enough
for the optimiser to stop, and the fit then reads as converged while sitting
hundreds of times above the noise floor (pass 19, W1).

:func:`flag_pole_collapse` is the one predicate: when two of its poles lie
within :data:`TIED` of the x span of each other AND the residuals are
systematic (lag-1 autocorrelation above :data:`SYSTEMATIC`; white noise sits near
0, a missed pole leaves a smooth wave near 1), ``exitFlag`` becomes 0 and
``warnings`` says why. The noise-floor test of ``fit_is_poor`` cannot be used
here: a pole's own curvature inflates the second-difference floor past the
collapsed fit's residual. A good fit is never touched, nor a systematic fit whose
poles are apart (a wrong model, not a collapse); the parameters never change.
"""

from __future__ import annotations

import itertools
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from quantized.calc.fit_covariance import UNDETERMINED_WARNING

from .fit_models_origin_dsl import SPECS

__all__ = ["SYSTEMATIC", "TIED", "flag_pole_collapse"]

SYSTEMATIC = 0.5  # lag-1 autocorrelation of the residuals above which they are not noise
MIN_POINTS = 12
TIED = 0.05  # two poles closer than this fraction of the x span are one pole
_POLE_KINDS = ("wpole", "shpole", "kpole")


def _systematic(result: dict[str, Any], x: ArrayLike, y: ArrayLike) -> bool:
    """Whether the residuals (x-sorted) are a smooth wave rather than noise."""
    xs, ys = np.asarray(x, dtype=float), np.asarray(y, dtype=float)
    fit = np.asarray(result.get("yFit", []), dtype=float)
    if fit.shape != ys.shape or ys.size < MIN_POINTS:
        return False
    e = (ys - fit)[np.argsort(xs, kind="stable")]
    if not bool(np.all(np.isfinite(e))) or float(e @ e) <= 0:
        return False
    return float(e[:-1] @ e[1:]) / float(e @ e) > SYSTEMATIC


def flag_pole_collapse(
    model: str,
    result: dict[str, Any],
    x: ArrayLike,
    y: ArrayLike,
) -> dict[str, Any]:
    """``result`` with ``exitFlag`` 0 and a warning when its poles collapsed."""
    spec = SPECS.get(model)
    if spec is None or (
        result["exitFlag"] == 0 and UNDETERMINED_WARNING not in result["warnings"]
    ):
        return result
    slots = [i for i, p in enumerate(spec.params) if spec.kinds.get(p) in _POLE_KINDS]
    if len(slots) < 2 or not _systematic(result, x, y):
        return result
    xs = np.asarray(x, dtype=float)
    span = float(np.nanmax(xs) - np.nanmin(xs))
    params = [float(v) for v in result["params"]]
    pos = {
        i: (-1.0 / params[i] if spec.kinds[spec.params[i]] == "kpole" and params[i] != 0
            else -params[i])
        for i in slots
    }
    for i, j in itertools.combinations(slots, 2):
        if abs(pos[i] - pos[j]) <= TIED * span:
            result["exitFlag"] = 0
            result["warnings"] = [
                *result["warnings"],
                f"the poles {spec.params[i]} and {spec.params[j]} collapsed onto one place "
                f"(x = {pos[i]:.4g} and {pos[j]:.4g}) and the residuals are systematic, "
                "not noise: treat these parameters as unconverged and refit from a start with "
                "the poles apart",
            ]
            return result
    return result
