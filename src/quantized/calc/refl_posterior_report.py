"""What a posterior sample of a reflectivity fit is reported as, whichever sampler drew it.

Pure calc layer, shared by DREAM (``calc.refl_dream``) and the gradient sampler
(``calc.refl_posterior_nuts``) so the two results have ONE shape: per parameter the median, the
central 68 and 95 % intervals, the best draw, R-hat, whether a bound rather than the data limits the
95 % interval; the derived (expression) parameters; the correlation matrix of the draws; and the
credible bands of R(Q) and of the SLD profile.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_domain import moment_notes, sign_notes, swap_notes
from quantized.calc.refl_domain_moment import moment_degeneracies, moment_factor_sign_notes
from quantized.calc.refl_dream_bands import derived_posteriors, posterior_bands
from quantized.calc.refl_dream_check import finite, interval
from quantized.calc.refl_graded import ReflStack
from quantized.calc.refl_model import ReflChannel, ReflParams

__all__ = ["band_report", "model_notes", "parameter_report"]

F64 = NDArray[np.float64]
# When do the bounds, not the data, limit a 95% interval? When it ends within _NEAR of its own
# width of a bound (the posterior is cut off there; a Gaussian one is when the bound is within
# ~2.35 sigma of the median), or spans over _WIDE of the bounds (the data hardly confine it: a flat
# posterior spans 95%). Relative to the interval, not the span, so a well-determined value far from
# its bound in a wide range (a background of 2e-7 in [0, 1e-5]) is not flagged. Measured over
# seeds 1-10: a degenerate thickness pair spans 0.85-0.97 of its range, ending 0.002-0.07 of its
# width from a bound.
_NEAR = 0.1
_WIDE = 0.5


def parameter_report(
    params: ReflParams, pool: F64, best_x: F64, rhat: F64, flagged: list[str],
    unmeasured: list[str], extra: dict[int, dict[str, Any]] | None = None,
) -> tuple[list[dict[str, Any]], list[list[float | None]], list[str]]:
    """``(parameters, correlation, warnings)`` for draws ``pool`` (N, n_free) of the normalised
    free vector. ``extra[k]`` adds fields to the k-th free parameter's record."""
    n_free = len(params.free)
    draws = params.lo + pool * params.span
    best = params.lo + np.asarray(best_x, dtype=float) * params.span
    stats: dict[int, dict[str, Any]] = {}
    edge: list[str] = []
    for k, i in enumerate(params.free):
        col = draws[:, k]
        i95 = interval(col, 2.5, 97.5)
        width = i95[1] - i95[0]
        gap = min(i95[0] - params.lo[k], params.lo[k] + params.span[k] - i95[1])
        reaches = gap <= _NEAR * width or width > _WIDE * params.span[k]
        if reaches:
            edge.append(params.names[i])
        stats[i] = {
            "median": float(np.median(col)), "interval68": interval(col, 16.0, 84.0),
            "interval95": i95, "map": float(best[k]), "rhat": finite(float(rhat[k])),
            "rhat_flag": params.names[i] in flagged or params.names[i] in unmeasured,
            "at_bound": reaches, **((extra or {}).get(k, {})),
        }
    warnings: list[str] = []
    if edge:
        warnings.append("the bounds, not the data, limit the 95% interval (it ends at a "
                        "bound, or spans most of the range; widen the bound, or fix or tie "
                        "the parameter) for: " + ", ".join(edge))
    out = [{"name": n, "tie": params.tie[i], **stats[params.root[i]]}
           for i, n in enumerate(params.names) if params.root[i] in stats]
    out += derived_posteriors(params, pool, np.asarray(best_x, dtype=float))
    with np.errstate(invalid="ignore", divide="ignore"):
        corr = np.corrcoef(draws.T) if draws.shape[0] > 1 else np.full((n_free, n_free), np.nan)
    corr = np.atleast_2d(corr)
    return out, [[finite(float(val)) for val in row] for row in corr], warnings


def band_report(
    params: ReflParams, chans: list[ReflChannel], masks: list[NDArray[np.bool_]],
    stack: ReflStack, pool: F64, band_draws: int, seed: int | None, sld_points: int,
    progress: Callable[[float], None] | None, abort_check: Callable[[], bool] | None,
) -> tuple[Any, Any, Any, int]:
    """``(r_bands, sld_bands, magnetic_bands, n_draws_used)`` over up to ``band_draws`` draws."""
    pick = np.sort(np.random.default_rng(seed).choice(
        pool.shape[0], size=min(band_draws, pool.shape[0]), replace=False))
    r_bands, sld_bands, mag_bands = posterior_bands(
        params, chans, masks, stack, pool[pick], sld_points, progress, abort_check)
    return r_bands, sld_bands, mag_bands, int(pick.size)


def model_notes(params: ReflParams, stack: ReflStack, best_x: F64) -> list[str]:
    """What the data cannot say about the angles and the two stacks (``calc.refl_domain``): the
    posterior then has two equal modes, and an interval of either is not the answer."""
    v = params.full(np.asarray(best_x, dtype=float))
    out = list(sign_notes(params, v))
    out += (moment_degeneracies(params, v, stack)[0] or moment_notes(params, v, stack)[0]
            or swap_notes(params, v, stack)[0])
    out += moment_factor_sign_notes(params, v)
    return out
