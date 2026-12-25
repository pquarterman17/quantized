"""Fit a built-in model by name, as the Curve Fit screen does. Pure calc layer.

For the library call (``quantized.api.fit_model``, so ``qz run`` and the exported
script) and Compare models. The start logic is ``fit_app_starts``, shared with
``POST /api/fitting/fit``.
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.fit_app_starts import fit_from_app_starts
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_constraints import active_ties, free_bounds, tied_curve_fit
from quantized.calc.fit_holds import check_start_rows
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.calc.fit_start_auto import start_with_auto
from quantized.calc.fitting import curve_fit

__all__ = ["fit_model"]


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

    result = fit_from_app_starts(
        model, run, start, xs, ys, auto=p0 is None, fixed=held,
        guess=lambda: auto_guess(model, xs, ys), weighted=weights is not None,
    )
    result["paramNames"] = names
    return result
