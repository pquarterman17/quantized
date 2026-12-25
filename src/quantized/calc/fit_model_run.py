"""What a fit of a named model does around ``curve_fit``: which start it keeps
and what it flags. Pure calc layer.

One function for the Curve Fit screen (``POST /api/fitting/fit``), the library
call (``quantized.api.fit_model``, so ``qz run`` and the exported script) and
Compare models. They each had their own copy, or none, and gave different
parameters for the same data.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_collapse import flag_pole_collapse
from quantized.calc.fit_constraints import active_ties, free_bounds, tied_curve_fit
from quantized.calc.fit_guess_rescue import rescue_alternatives, rescue_start
from quantized.calc.fit_holds import check_start_rows
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.calc.fit_peak_range import attach_peak_range_notes
from quantized.calc.fit_start_auto import start_with_auto
from quantized.calc.fit_start_fallback import fit_with_start_fallback, flag_stalled_user_start
from quantized.calc.fitting import curve_fit

__all__ = ["fit_from_start", "fit_model"]


def fit_from_start(
    model: str,
    run: Callable[[Any], dict[str, Any]],
    p0: Sequence[float],
    *,
    auto: bool,
    fixed: Sequence[bool] | None,
    x: ArrayLike,
    y: ArrayLike,
    weighted: bool,
) -> dict[str, Any]:
    """``run(start)`` (a ``curve_fit`` with every option bound) from ``p0``.

    ``auto``: the caller gave no start, ``p0`` is the automatic guess. A poor
    automatic fit is retried from the catalogue start; a start the caller gave
    stands, but a fit that stalled on it is not reported as converged.
    """
    held = list(fixed or [])
    # An auto-guess is a heuristic: if it fits poorly, also try the
    # catalogue start and keep the lower residual (calc.fit_start_fallback).
    # Held parameters keep the start they were checked against, so skip then.
    if auto and not any(held):
        result = fit_with_start_fallback(
            run, p0, FIT_MODELS[model]["p0"], x, y, weighted=weighted,
            rescue=lambda: rescue_start(model, x, y),
        )
    elif auto:
        result = run(p0)  # held parameters keep the start they were checked against
    else:
        # The user's own start stands, but a fit that stalled on it is not
        # presented as converged (calc.fit_start_fallback). A held parameter
        # keeps the user's value in every alternative start, so the
        # comparison is between fits of the same problem.
        def keep_held(start: Sequence[float]) -> list[float]:
            return [float(p0[j]) if j < len(held) and held[j] else float(v)
                    for j, v in enumerate(start)]

        result = flag_stalled_user_start(
            lambda start: run(keep_held(start)), run(p0),
            lambda: keep_held(auto_guess(model, x, y)),
            keep_held(FIT_MODELS[model]["p0"]), x, y, weighted=weighted,
            extra_starts=rescue_alternatives(model, x, y, keep_held),
        )
    if not any(held):
        # A fit that ended with its poles on top of each other is not converged.
        result = flag_pole_collapse(model, result, x, y)
    # A peak fitted where the data are not: a note beside the result, never a failure.
    return attach_peak_range_notes(model, result, x)


def fit_model(
    model: str,
    x: ArrayLike,
    y: ArrayLike,
    *,
    p0: Sequence[float | None] | None = None,
    lower: Sequence[float | None] | None = None,
    upper: Sequence[float | None] | None = None,
    fixed: Sequence[bool] | None = None,
    weights: ArrayLike | None = None,
    constraints: Sequence[str] | None = None,
) -> dict[str, Any]:
    """Fit a built-in model BY NAME (``"Gaussian"``, ``"Linear"``, …) to
    ``(x, y)`` — what the app's Curve Fit and ``POST /api/fitting/fit`` do,
    with the same rules for unweighted or direct ``weights``.

    ``p0`` defaults to the model's automatic initial guess from the data,
    exactly as the app's fit does (a ``None`` entry is guessed too), and like it
    retries a poor automatic fit from the model's catalogue start; bounds
    default to unbounded, and a ``None`` entry in ``lower``/``upper`` is an
    open side (as the endpoint reads a JSON ``null``). A HELD parameter
    (``fixed``) whose start lies outside its own bounds is refused with
    ``ValueError``, as the endpoint refuses it (a clipped start would be
    reported as held while it is not). ``constraints`` ties parameters: one
    entry per parameter, ``""`` = free, else an expression of free ones
    (``"A/2"``, ``"p1+0.5"``; :func:`calc.fit_constraints.tied_curve_fit`). With ``fixed``
    omitted, a model's default holds apply (as in the app) to the untied ones.
    Returns :func:`curve_fit`'s result (``params``, ``errors``, ``R2``,
    ``yFit``…) plus ``paramNames``. Raises ``ValueError`` for an unknown model
    name.
    """
    if model not in FIT_MODELS:
        raise ValueError(f"unknown fit model {model!r}")
    xs = np.asarray(x, dtype=float)
    ys = np.asarray(y, dtype=float)

    def model_fcn(xx: NDArray[np.float64], pp: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray(evaluate(model, xx, pp), dtype=float)

    names = list(FIT_MODELS[model]["paramNames"])
    for name, given in (
        ("p0", p0), ("lower", lower), ("upper", upper), ("fixed", fixed),
        ("constraints", constraints),
    ):
        if given is not None and len(given) != len(names):
            raise ValueError(
                f"{name} has {len(given)} entries but {model} has {len(names)} parameters"
            )
    held = default_fixed(model, None if fixed is None else list(fixed), constraints)
    lo, hi = with_domain_bounds(model, lower, upper)
    start = start_with_auto(model, p0, xs, ys, lo, hi)
    ties = active_ties(constraints)
    check_start_rows(names, start, held, free_bounds(ties, lo), free_bounds(ties, hi))

    def run(p: Sequence[float]) -> dict[str, Any]:
        if ties:
            return tied_curve_fit(
                xs, ys, model_fcn, p, ties, names,
                lower=lo, upper=hi, fixed=held, weights=weights,
            )
        return curve_fit(xs, ys, model_fcn, p, lower=lo, upper=hi, fixed=held, weights=weights)

    result = fit_from_start(
        model, run, start, auto=p0 is None, fixed=held, x=xs, y=ys, weighted=weights is not None
    )
    result["paramNames"] = names
    return result
