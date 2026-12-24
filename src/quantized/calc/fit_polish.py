"""Gauss-Newton check of a Nelder-Mead "converged" point.

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. A collapsed simplex satisfies the stopping test
without being at a minimum -- typically a parameter started at exactly 0 whose
natural size is large (an offset on count data), left 20 standard errors out
with success reported. The linearised problem says so: it predicts a large
further drop in cost. Only then are steps taken, each accepted only if the true
cost falls, so a fit that is already at its minimum is returned unchanged.

No step is taken from, or accepted onto, a point whose column-normalised
Jacobian is rank deficient (``fit_covariance.rank_deficient``): there the
linearised step is meaningless and sends a parameter to ~1e12 to fit a single
sample, which lowers the cost and hides a degenerate fit.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import rank_deficient, residual_jacobian

__all__ = ["polish"]

# A predicted relative drop in cost below this counts as "at the minimum".
_MIN_GAIN = 1e-6
_MAX_STEPS = 20
_HALVINGS = 8


def polish(
    resid: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    y_scale: float,
) -> NDArray[np.float64]:
    """Gauss-Newton steps from ``p`` while they are worth taking.

    ``resid`` returns the weighted residuals at the full bounded vector and
    ``y_scale`` is the norm of the weighted data (a residual at round-off of it
    is a perfect fit, left alone). Returns ``p`` itself when nothing improves.
    """
    best = np.asarray(p, dtype=float)
    idx = list(free_idx)
    if not idx:
        return best
    try:
        r = np.asarray(resid(best), dtype=float)
        cost = float(r @ r)
        jac: NDArray[np.float64] | None = None
        for _ in range(_MAX_STEPS):
            if not np.isfinite(cost) or cost <= (1e-10 * y_scale) ** 2:
                break
            if jac is None:
                jac = residual_jacobian(resid, best, idx, lower, upper, y_scale)
                if rank_deficient(jac):
                    break
            if not np.all(np.isfinite(jac)):
                break
            norms = np.linalg.norm(jac, axis=0)
            step = -np.linalg.lstsq(jac / norms, r, rcond=None)[0] / norms
            linear = r + jac @ step
            if cost - float(linear @ linear) <= _MIN_GAIN * cost:
                break
            for halving in range(_HALVINGS):
                trial = best.copy()
                trial[idx] = np.clip(best[idx] + step * 0.5**halving, lower[idx], upper[idx])
                r_new = np.asarray(resid(trial), dtype=float)
                c_new = float(r_new @ r_new)
                if np.isfinite(c_new) and c_new < cost * (1 - _MIN_GAIN):
                    ahead = residual_jacobian(resid, trial, idx, lower, upper, y_scale)
                    if rank_deficient(ahead):
                        continue
                    best, r, cost, jac = trial, r_new, c_new, ahead
                    break
            else:
                break
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        pass  # a model undefined beside the optimum: keep the best point found
    return best
