"""Gauss-Newton check of a Nelder-Mead "converged" point.

Pure calc layer, shared by ``calc.fitting.curve_fit`` and
``calc.global_curve_fit``. A collapsed simplex satisfies the stopping test
without being at a minimum -- typically a parameter started at exactly 0 whose
natural size is large (an offset on count data), left 20 standard errors out
with success reported. The linearised problem says so: it predicts a large
further drop in cost. Only then are steps taken, each accepted only if the true
cost falls, so a fit that is already at its minimum is returned unchanged.

The step is confined to the directions the data determine
(``fit_degeneracy.determined_step``), so it never moves along a null direction.
A step is not accepted onto a rank-deficient point unless ``sound(point)`` says
the deficiency is a redundancy of the model: a collapsed solution sends a
parameter to ~1e12 to fit a single sample, which lowers the cost and hides a
degenerate fit.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence

import numpy as np
from numpy.typing import NDArray

from .fit_covariance import rank_deficient, residual_jacobian
from .fit_degeneracy import STEP_CUTOFFS, determined_step

__all__ = ["finish", "polish"]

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
    sound: Callable[[NDArray[np.float64], NDArray[np.float64]], bool] | None = None,
) -> NDArray[np.float64]:
    """Gauss-Newton steps from ``p`` while they are worth taking.

    ``sound(point, jacobian)`` vets a rank-deficient destination (None: none
    is accepted). ``resid`` returns the weighted residuals at the full bounded vector and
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
            if not np.all(np.isfinite(jac)):
                break
            found = None
            for cutoff in STEP_CUTOFFS:
                step = determined_step(jac, r, cutoff)
                linear = r + jac @ step
                if cost - float(linear @ linear) <= _MIN_GAIN * cost:
                    continue
                for halving in range(_HALVINGS):
                    trial = best.copy()
                    trial[idx] = np.clip(best[idx] + step * 0.5**halving, lower[idx], upper[idx])
                    r_new = np.asarray(resid(trial), dtype=float)
                    c_new = float(r_new @ r_new)
                    if np.isfinite(c_new) and c_new < cost * (1 - _MIN_GAIN):
                        ahead = residual_jacobian(resid, trial, idx, lower, upper, y_scale)
                        if rank_deficient(ahead) and (sound is None or not sound(trial, ahead)):
                            continue
                        found = (trial, r_new, c_new, ahead)
                        break
                if found is not None:
                    break
            if found is None:
                break
            best, r, cost, jac = found
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        pass  # a model undefined beside the optimum: keep the best point found
    return best


def finish(
    resid: Callable[[NDArray[np.float64]], NDArray[np.float64]],
    p: NDArray[np.float64],
    free_idx: Sequence[int],
    lower: NDArray[np.float64],
    upper: NDArray[np.float64],
    y_scale: float,
    sound: Callable[[NDArray[np.float64], NDArray[np.float64]], bool],
    search: Callable[[NDArray[np.float64]], tuple[NDArray[np.float64], bool]],
    flat_cost: float,
) -> tuple[NDArray[np.float64], bool]:
    """``polish`` a converged simplex point -> ``(point, converged)``.

    A step out of a rank-deficient point is a way out of a collapse, not yet a
    fit: ``search(start)`` runs the optimiser on from there. If all that reaches
    is a cost no better than ``flat_cost`` (a constant), the original point is
    kept, so the caller reports the collapse.
    """
    out = polish(resid, p, free_idx, lower, upper, y_scale, sound)
    idx = list(free_idx)
    if np.array_equal(out, p) or not rank_deficient(
        residual_jacobian(resid, p, idx, lower, upper, y_scale)
    ):
        return out, True

    def cost(q: NDArray[np.float64]) -> float:
        with np.errstate(all="ignore"):
            r = np.asarray(resid(q), dtype=float)
            return float(r @ r)

    again, done = search(out)
    again = polish(resid, again, free_idx, lower, upper, y_scale, sound)
    if cost(again) <= cost(out):
        out = again
    else:
        done = True
    if cost(out) >= flat_cost:
        return p, True
    return out, done
