"""The start logic of the app's single-curve fit, shared with headless callers.

Pure calc layer. ``POST /api/fitting/fit`` and :func:`quantized.api.fit_model`
(so ``qz run`` and the exported pipeline script) both run this, so a fit
replays to the same parameters outside the app.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

from numpy.typing import ArrayLike

from quantized.calc.fit_collapse import flag_pole_collapse
from quantized.calc.fit_guess_rescue import rescue_alternatives, rescue_start
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_peak_range import attach_peak_range_notes
from quantized.calc.fit_start_fallback import fit_with_start_fallback, flag_stalled_user_start

__all__ = ["fit_from_app_starts"]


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
            run, p0, FIT_MODELS[model]["p0"], x, y, weighted=weighted,
            rescue=lambda: rescue_start(model, x, y),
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
            extra_starts=rescue_alternatives(model, x, y, keep_held),
        )
    if not any(held):
        # A fit that ended with its poles on top of each other is not converged.
        result = flag_pole_collapse(model, result, x, y)
    # A peak fitted where the data are not: a note beside the result, never a failure.
    return attach_peak_range_notes(model, result, x)

