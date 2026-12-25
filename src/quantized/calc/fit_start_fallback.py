"""Fit from the auto-guess, and from the catalogue start when that fit is poor.

Pure calc layer. An automatic initial guess is a heuristic: on some shapes it
lands in a local minimum, or in a degenerate corner where a parameter never
moves, although the same fit converges from the model's catalogue start values
(``FIT_MODELS[name]["p0"]``). :func:`fit_with_start_fallback` runs the
auto-guess fit first; when :func:`fit_is_poor` says it did badly it also fits
from the catalogue start and keeps whichever has the LOWER residual sum of
squares. A fit that was not poor is returned untouched, so no good answer
changes; a poor one is only ever replaced by a strictly better one.

A fit is poor when any of these holds:

* ``exitFlag == 0``: the optimizer did not converge, a free parameter stalled
  at its start, the model is undefined at the optimum, or R² < 0 (all of these
  are already reported in ``warnings``);
* a fitted parameter is not finite, or has run away to more than
  :data:`RUNAWAY` times the larger of 1 and its catalogue start;
* (unweighted fits of at least :data:`MIN_NOISE_POINTS` points) the residual
  sum of squares exceeds :data:`NOISE_FACTOR` times the noise floor the data
  itself implies. The floor is ``n * s**2`` with ``s**2`` the mean of
  ``(y[i-1] - 2 y[i] + y[i+1])**2 / 6`` over x-sorted points: the second
  difference of white noise has variance ``6 sigma**2``, and curvature of the
  signal only raises the estimate, so this errs towards "not poor".

While it is still poor, a second data-driven start (``fit_guess_rescue``) is
tried the same way.

The result carries ``start``: ``"auto"``, ``"catalogue"`` or ``"data"``, the
start whose fit was kept. When another start won, ``warnings`` also says so (it does
not change ``exitFlag``: the kept fit's own convergence decides that).
"""

from __future__ import annotations

import math
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_metrics import exact_fit_ss

__all__ = [
    "MIN_NOISE_POINTS",
    "NOISE_FACTOR",
    "RUNAWAY",
    "STALL_FACTOR",
    "fit_is_poor",
    "fit_with_start_fallback",
    "pooled_fit_is_poor",
    "flag_stalled_user_start",
]

NOISE_FACTOR = 2.0
MIN_NOISE_POINTS = 12
RUNAWAY = 1e6
# A fit from a user-typed start is flagged stalled when another start fits this many times better.
STALL_FACTOR = 2.0

FitRun = Callable[[Any], dict[str, Any]]  # a start vector, or one per dataset (global fit)


def _ssr(result: dict[str, Any]) -> float:
    """The residual sum of squares: ``chiSq`` is a number, or one per dataset (global fit)."""
    return float(np.sum(result["chiSq"]))


def _noise_floor_ssr(x: ArrayLike, y: ArrayLike) -> float | None:
    """Residual sum of squares a perfect model would leave, from the data alone."""
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    ok = np.isfinite(xv) & np.isfinite(yv)
    xv, yv = xv[ok], yv[ok]
    if yv.size < MIN_NOISE_POINTS:
        return None
    ys = yv[np.argsort(xv, kind="stable")]
    d2 = ys[:-2] - 2.0 * ys[1:-1] + ys[2:]
    return float(yv.size * np.mean(d2**2) / 6.0)


def fit_is_poor(
    result: dict[str, Any],
    p0_catalogue: Sequence[float],
    x: ArrayLike,
    y: ArrayLike,
    *,
    weighted: bool = False,
) -> bool:
    """Whether ``result`` (a ``curve_fit`` dict) warrants trying another start."""
    if result["exitFlag"] == 0:
        return True
    params = np.asarray(result["params"], dtype=float)
    if not bool(np.all(np.isfinite(params))):
        return True
    scale = np.maximum(1.0, np.abs(np.asarray(p0_catalogue, dtype=float)))
    if bool(np.any(np.abs(params) > RUNAWAY * scale)):
        return True
    if weighted:
        return False
    floor = _noise_floor_ssr(x, y)
    return floor is not None and _ssr(result) > NOISE_FACTOR * floor


def _trustworthy(
    alt: dict[str, Any], best: dict[str, Any], p0_catalogue: Sequence[float]
) -> bool:
    """Whether a fit from the second data-derived start may replace ``best``.

    It searches widely, and on data the model does not describe it can lower the
    residual a little by running to parameters of 1e9. So it must fit
    :data:`STALL_FACTOR` times better, and converge if ``best`` did (or fit a
    hundred times better). A smaller
    gain only replaces an unconverged fit, with parameters in range.
    """
    much_better = _ssr(alt) * STALL_FACTOR <= _ssr(best)
    if best["exitFlag"] != 0:
        # The solver can leave an exact fit unflagged, so a hundredfold gain counts too.
        converged = alt["exitFlag"] != 0 or _ssr(alt) * 100.0 <= _ssr(best)
        return bool(much_better and converged)
    scale = np.maximum(1.0, np.abs(np.asarray(p0_catalogue, dtype=float)))
    in_range = np.all(np.abs(np.asarray(alt["params"], dtype=float)) <= RUNAWAY * scale)
    return bool(much_better or in_range)


def pooled_fit_is_poor(
    result: dict[str, Any],
    p0_catalogue: Sequence[float],
    series: Sequence[tuple[ArrayLike, ArrayLike]],
    *,
    weighted: bool = False,
    present: ArrayLike | None = None,
) -> bool:
    """:func:`fit_is_poor` for a global fit: ``params`` is one row per dataset and
    the noise floor is the sum of every dataset's own floor (a floor taken over
    the concatenated data would count the jumps between datasets as noise).
    ``present`` (datasets x parameters) marks the slots a dataset's own model has;
    the others are NaN in a per-dataset-model fit and are not looked at."""
    if result["exitFlag"] == 0:
        return True
    params = np.asarray(result["params"], dtype=float)
    scale = np.maximum(1.0, np.abs(np.asarray(p0_catalogue, dtype=float)))
    if present is not None:
        keep = np.asarray(present, dtype=bool)
        params, scale = params[keep], np.broadcast_to(scale, keep.shape)[keep]
    if not bool(np.all(np.isfinite(params))):
        return True
    if bool(np.any(np.abs(params) > RUNAWAY * scale)):
        return True
    floors = [_noise_floor_ssr(xs, ys) for xs, ys in series]
    if weighted or any(f is None for f in floors):
        return False
    return _ssr(result) > NOISE_FACTOR * sum(f for f in floors if f is not None)


def fit_with_start_fallback(
    run: FitRun,
    p0_auto: Sequence[float],
    p0_catalogue: Sequence[float],
    x: ArrayLike,
    y: ArrayLike,
    *,
    weighted: bool = False,
    rescue: Callable[[], Sequence[float] | None] | None = None,
) -> dict[str, Any]:
    """``run(p0)`` from the auto-guess, retried from other starts while poor.

    ``run`` fits with every request option already bound and returns the
    ``curve_fit`` dict. The catalogue start is tried first and then, while the
    fit kept so far is still poor, ``rescue()`` (a second data-driven start,
    ``fit_guess_rescue.rescue_start``; None = there is none). Keeps the fit with
    the lowest ``chiSq`` (the residual sum of squares the fit minimises,
    weighted when the fit is). A retry that raises, or is not finite, changes
    nothing.
    """
    best = run(p0_auto)
    best["start"] = "auto"

    def poor() -> bool:
        return fit_is_poor(best, p0_catalogue, x, y, weighted=weighted)

    if not poor():
        return best
    retries: list[tuple[str, str, Callable[[], Sequence[float] | None]]] = []
    if list(p0_auto) != list(p0_catalogue):
        retries.append(("catalogue", "the model's catalogue start values were",
                        lambda: p0_catalogue))
    if rescue is not None:
        retries.append(("data", "a second start derived from the data was", rescue))
    for label, what, build in retries:
        if label != "catalogue" and not poor():
            break
        try:
            start = build()
            if start is None:
                continue
            alt = run(start)
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            continue
        alt_ssr, best_ssr = _ssr(alt), _ssr(best)
        if not math.isfinite(alt_ssr) or (math.isfinite(best_ssr) and alt_ssr >= best_ssr):
            continue
        if label == "data" and not _trustworthy(alt, best, p0_catalogue):
            continue
        alt["start"] = label
        alt["warnings"] = [
            *alt["warnings"],
            f"the auto-guess start fitted poorly, so {what} used instead (residual sum of "
            f"squares {alt_ssr:.6g} versus {best_ssr:.6g})",
        ]
        best = alt
    return best


def flag_stalled_user_start(
    run: FitRun,
    result: dict[str, Any],
    auto_start: Callable[[], Sequence[Any]],
    p0_catalogue: Sequence[Any],
    x: ArrayLike,
    y: ArrayLike,
    *,
    weighted: bool = False,
    is_poor: Callable[[dict[str, Any]], bool] | None = None,
    use_catalogue: bool = True,
    extra_starts: Sequence[tuple[str, Callable[[], Sequence[Any]]]] = (),
) -> dict[str, Any]:
    """Refuse to present a stalled fit from a start the user supplied as a good one.

    ``result`` is the fit from the user's own start. The user's start and its
    parameters are NEVER replaced (a deliberate start may aim at a particular
    minimum). But when the fit is poor (:func:`fit_is_poor`) and the
    automatic or catalogue start reaches a residual sum of squares at least
    :data:`STALL_FACTOR` times lower, the optimiser has stopped on a ridge
    (Origin's FarazdaghiHarris start ``a = -3975, b = 3977, c = 5e-6`` is a
    cancelling pair on one) and "converged" is false: ``exitFlag`` becomes 0 and
    ``warnings`` names the lower residual and the start that reached it.
    ``auto_start`` is only called when the fit is poor. An unweighted fit that lies on the data
    to nine digits has not stalled, however much closer another start comes.
    ``is_poor`` replaces the single-curve :func:`fit_is_poor` test for a fit of several curves
    at once (the global fit pools the noise floor of every dataset). ``use_catalogue``
    False (a custom equation has no catalogue start) tries the automatic start only.
    ``extra_starts`` are further ``(label, start())`` alternatives, tried last and built only when
    needed (a global fit that mixes registry and equation members has a catalogue row for the
    registry members only).
    """
    poor = is_poor or (lambda r: fit_is_poor(r, p0_catalogue, x, y, weighted=weighted))
    if result["exitFlag"] == 0 or not poor(result):
        return result
    own = _ssr(result)
    if not weighted and own <= exact_fit_ss(y):
        return result
    try:
        candidates = [("automatic", list(auto_start()))]
    except (ValueError, ArithmeticError, np.linalg.LinAlgError):
        candidates = []
    if use_catalogue:
        candidates.append(("catalogue", list(p0_catalogue)))
    lazy = list(extra_starts)
    while candidates or lazy:
        if not candidates:
            label, build = lazy.pop(0)
            try:
                candidates.append((label, list(build())))
            except (ValueError, ArithmeticError, np.linalg.LinAlgError):
                continue
        label, start = candidates.pop(0)
        try:
            alt = run(start)
        except (ValueError, ArithmeticError, np.linalg.LinAlgError):
            continue
        alt_ssr = _ssr(alt)
        if math.isfinite(alt_ssr) and (not math.isfinite(own) or alt_ssr * STALL_FACTOR <= own):
            result["exitFlag"] = 0
            result["warnings"] = [
                *result["warnings"],
                "the fit stalled from the start values given: its residual sum of squares "
                f"{own:.6g} is far above the {alt_ssr:.6g} that the {label} start reaches; "
                f"treat these parameters as unconverged and refit from the {label} start",
            ]
            return result
    return result
