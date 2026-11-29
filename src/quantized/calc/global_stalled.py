"""The stalled-start check for a global fit (same predicate as ``/fit``).

Pure calc layer. :func:`flag_stalled_global` runs
``fit_start_fallback.flag_stalled_user_start`` on a global fit made from the
caller's own start rows: when the fit is poor against the POOLED noise floor of
every dataset and the automatic or catalogue start reaches a residual at least
``STALL_FACTOR`` times lower, the result keeps the caller's parameters but is
reported unconverged (``exitFlag`` 0) with a warning. Nothing is replaced.
Fits with a held parameter are left alone: a start the caller froze values in
is not comparable with a start that moves them.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import ArrayLike

from .fit_start_fallback import FitRun, flag_stalled_user_start, pooled_fit_is_poor

__all__ = ["flag_stalled_global"]


def flag_stalled_global(
    run: FitRun,
    result: dict[str, Any],
    auto_start: Callable[[], Sequence[Any]],
    p0_catalogue: Sequence[float],
    series: Sequence[tuple[ArrayLike, ArrayLike]],
    *,
    weighted: bool = False,
    held: Any = None,
) -> dict[str, Any]:
    """``result`` (from ``run(user rows)``) with ``exitFlag`` 0 if it stalled."""
    if held is not None and bool(np.any(np.asarray(held, dtype=bool))):
        return result
    rows = [list(p0_catalogue)] * len(series)
    empty = np.empty(0)
    return flag_stalled_user_start(
        run, result, auto_start, rows, empty, empty, weighted=weighted,
        is_poor=lambda r: pooled_fit_is_poor(r, p0_catalogue, series, weighted=weighted),
    )
