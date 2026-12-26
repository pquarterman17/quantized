"""The Nelder-Mead pass of the simultaneous peak fit (``peak_multifit``). Pure calc layer."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.optimize import minimize

__all__ = ["simplex"]

# Share of a polished fit's budget the Nelder-Mead seed pass may use; the
# bounded least-squares polish gets the rest.
_SIMPLEX_SHARE = 0.4


class _OutOfTime(Exception):
    """Raised inside the simplex objective once its slice of the budget is gone."""


def simplex(
    objective: Callable[[NDArray[np.float64]], float], p0: NDArray[np.float64], fev: int,
    t_end: float | None, deadline_s: float | None,
) -> tuple[NDArray[np.float64], bool, str]:
    """Nelder-Mead from ``p0``. With ``t_end`` it may use ``_SIMPLEX_SHARE`` of the time
    left and returns its best point so far when that runs out (``ok`` False)."""
    simplex_end = None if t_end is None else time.monotonic() + _SIMPLEX_SHARE * (
        t_end - time.monotonic())
    best: list[Any] = [np.asarray(p0, dtype=float), math.inf]
    if simplex_end is None:
        obj = objective
    else:
        def obj(pf: NDArray[np.float64]) -> float:
            if time.monotonic() > simplex_end:
                raise _OutOfTime
            f = objective(pf)
            if f < best[1]:
                best[0], best[1] = np.array(pf, dtype=float), f
            return f
    try:
        res = minimize(
            obj, p0, method="Nelder-Mead",
            options={"maxiter": 30000, "maxfev": fev, "xatol": 1e-10, "fatol": 1e-14},
        )
        return np.asarray(res.x, dtype=float), bool(res.success), str(res.message)
    except _OutOfTime:
        return (np.asarray(best[0], dtype=float), False,
                f"simplex stopped at its share of the {deadline_s:g} s time limit")
