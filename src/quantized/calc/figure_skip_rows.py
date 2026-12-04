"""Rows a curve leaves out of its line (plan item 55, audit row C61: "every n-th row").

Wire key ``skip_rows`` on a series style: row positions of the request's dataset that this
series does NOT draw and that must not break its line. Matplotlib breaks a line at a NaN, so
the kept points are drawn from the arrays with those rows REMOVED: the line joins the kept
points, as the canvas does across the ``undefined`` cells it leaves for them
(``lib/plotRowWindow.ts``). A genuinely missing cell is not listed here and breaks the line as
ever. Only a plain line series reads it (the frontend sends it for no other); a list that does
not fit the series is ignored.
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["drop_skipped_rows"]


def drop_skipped_rows(
    xv: NDArray[np.float64], yv: NDArray[np.float64], spec: Mapping[str, Any] | None
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """``(x, y)`` without the rows ``spec["skip_rows"]`` names (the same arrays if none fit)."""
    rows = spec.get("skip_rows") if spec else None
    if not isinstance(rows, list) or not rows:
        return xv, yv
    n = len(xv)
    skip = np.zeros(n, dtype=bool)
    for r in rows:
        if isinstance(r, int) and not isinstance(r, bool) and 0 <= r < n:
            skip[r] = True
    if not skip.any():
        return xv, yv
    return xv[~skip], yv[~skip]
