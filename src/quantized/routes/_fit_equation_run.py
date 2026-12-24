"""The equation-fit run: fit from the resolved start, then flag a stalled typed start.

Split out of ``routes/fitting.py`` (module-size ceiling). The typed start and its
parameters are never replaced; the check is the same predicate as ``/fit``
(``calc.fit_start_fallback.flag_stalled_user_start``).
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike, NDArray

from quantized.calc.fit_equation_init import auto_start
from quantized.calc.fit_start_fallback import flag_stalled_user_start
from quantized.calc.fitting import curve_fit
from quantized.routes._fit_options import stats_kwargs

Fcn = Callable[[NDArray[np.float64], NDArray[np.float64]], NDArray[np.float64]]


def run_equation_fit(
    req: Any,
    fcn: Fcn,
    names: Sequence[str],
    x: ArrayLike,
    y: ArrayLike,
    p0: Sequence[float],
    given: Sequence[float | None],
    lower: Sequence[float] | None,
    upper: Sequence[float] | None,
    weights: ArrayLike | None,
) -> dict[str, Any]:
    """``curve_fit`` from ``p0``; a fit that stalled on a user-typed start is flagged unconverged.

    Held values keep their start, so nothing is compared then; an all-blank start is
    already the automatic one.
    """

    def run(start: Sequence[float]) -> dict[str, Any]:
        return curve_fit(
            x, y, fcn, start,
            lower=lower, upper=upper, weights=weights,
            fixed=req.fixed, calc_errors=req.calc_errors, param_names=names, **stats_kwargs(req),
        )  # fmt: skip

    result = run(p0)
    if any(g is not None for g in given) and not (req.fixed and any(req.fixed)):
        result = flag_stalled_user_start(
            run, result,
            lambda: auto_start(fcn, names, x, y, lower=lower, upper=upper),
            [1.0] * len(names), x, y, weighted=weights is not None,
        )  # fmt: skip
    return result
