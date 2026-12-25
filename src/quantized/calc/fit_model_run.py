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

from numpy.typing import ArrayLike

from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_collapse import flag_pole_collapse
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_peak_range import attach_peak_range_notes
from quantized.calc.fit_start_fallback import fit_with_start_fallback, flag_stalled_user_start

__all__ = ["fit_from_start"]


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
            run, p0, FIT_MODELS[model]["p0"], x, y, weighted=weighted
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
        )
    if not any(held):
        # A fit that ended with its poles on top of each other is not converged.
        result = flag_pole_collapse(model, result, x, y)
    # A peak fitted where the data are not: a note beside the result, never a failure.
    return attach_peak_range_notes(model, result, x)
