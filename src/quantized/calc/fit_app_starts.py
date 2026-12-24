"""The start logic of the app's single-curve fit, shared with headless callers.

Pure calc layer. ``POST /api/fitting/fit`` and :func:`quantized.api.fit_model`
(so ``qz run`` and the exported pipeline script) both run this, so a fit
replays to the same parameters outside the app.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_collapse import flag_pole_collapse
from quantized.calc.fit_holds import check_start_rows
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate, with_domain_bounds
from quantized.calc.fit_peak_range import attach_peak_range_notes
from quantized.calc.fit_start_auto import start_with_auto
from quantized.calc.fit_start_fallback import fit_with_start_fallback, flag_stalled_user_start
from quantized.calc.fitting import curve_fit

__all__ = ["fit_from_app_starts", "fit_model"]


def fit_from_app_starts(
    model: str,
    run: Callable[[Sequence[float]], dict[str, Any]],
    p0: Sequence[float],
    x: ArrayLike,
    y: ArrayLike,
    *,
    auto: bool,
    fixed: Sequence[bool] | None,
    guess: Callable[[], Sequence[float]],
    weighted: bool = False,
) -> dict[str, Any]:
    """``run(p0)`` with the app's retries and checks. ``auto``: the caller gave
    no start, so ``p0`` is the automatic guess; ``guess`` computes that guess
    again for checking a start the caller did give."""
    held = list(fixed or [])
    # An auto-guess is a heuristic: if it fits poorly, also try the catalogue
    # start and keep the lower residual (calc.fit_start_fallback). Held
    # parameters keep the start they were checked against, so skip then.
    if auto and not any(held):
        result = fit_with_start_fallback(
            run, p0, FIT_MODELS[model]["p0"], x, y, weighted=weighted
        )
    elif auto:
        result = run(p0)
    else:
        # The user's own start stands, but a fit that stalled on it is not
        # presented as converged. A held parameter keeps the user's value in
        # every alternative start, so the comparison is between fits of the
        # same problem.
        def keep_held(start: Sequence[float]) -> list[float]:
            return [float(p0[j]) if j < len(held) and held[j] else float(v)
                    for j, v in enumerate(start)]

        result = flag_stalled_user_start(
            lambda start: run(keep_held(start)), run(p0),
            lambda: keep_held(guess()),
            keep_held(FIT_MODELS[model]["p0"]), x, y, weighted=weighted,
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
) -> dict[str, Any]:
    """Fit a built-in model BY NAME (``"Gaussian"``, ``"Linear"``, …) to
    ``(x, y)`` — what the app's Curve Fit and ``POST /api/fitting/fit`` do,
    with the same rules for unweighted or direct ``weights``.

    ``p0`` defaults to the model's automatic initial guess from the data,
    exactly as the app's fit does (a ``None`` entry is guessed too), with the
    app's retry when that guess fits poorly; ``fixed`` defaults to the
    model's own holds; bounds default to unbounded, and a ``None`` entry in
    ``lower``/``upper`` is an open side (as the endpoint reads a JSON ``null``). A HELD parameter
    (``fixed``) whose start lies outside its own bounds is refused with
    ``ValueError``, as the endpoint refuses it (a clipped start would be
    reported as held while it is not). Returns :func:`curve_fit`'s result
    (``params``, ``errors``, ``R2``, ``yFit``…) plus ``paramNames``. Raises
    ``ValueError`` for an unknown model name.
    """
    if model not in FIT_MODELS:
        raise ValueError(f"unknown fit model {model!r}")
    xs = np.asarray(x, dtype=float)
    ys = np.asarray(y, dtype=float)

    def model_fcn(xx: NDArray[np.float64], pp: NDArray[np.float64]) -> NDArray[np.float64]:
        return np.asarray(evaluate(model, xx, pp), dtype=float)

    n_params = len(FIT_MODELS[model]["paramNames"])
    for name, given in (("p0", p0), ("lower", lower), ("upper", upper), ("fixed", fixed)):
        if given is not None and len(given) != n_params:
            raise ValueError(
                f"{name} has {len(given)} entries but {model} has {n_params} parameters"
            )
    holds = default_fixed(model, None if fixed is None else [bool(f) for f in fixed])
    lo, hi = with_domain_bounds(model, lower, upper)
    start = start_with_auto(model, p0, xs, ys, lo, hi)
    check_start_rows(FIT_MODELS[model]["paramNames"], start, holds, lo, hi)

    def run(p: Sequence[float]) -> dict[str, Any]:
        return curve_fit(xs, ys, model_fcn, p, lower=lo, upper=hi, fixed=holds, weights=weights)

    result = fit_from_app_starts(
        model, run, start, xs, ys, auto=p0 is None, fixed=holds,
        guess=lambda: auto_guess(model, xs, ys), weighted=weights is not None,
    )
    result["paramNames"] = list(FIT_MODELS[model]["paramNames"])
    return result
