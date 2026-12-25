"""A cap on the bin count of a named histogram rule, checked before numpy
allocates the edges: ``"fd"``, ``"scott"`` and ``"auto"`` size bins from the
spread of the bulk of the data, so one far value can ask for billions.

Pure layer.
"""

from __future__ import annotations

import numpy as np
from numpy.typing import NDArray

from quantized.calc.render_lock import render_lock_is_held

__all__ = ["DRAWN_MAX_BINS", "MAX_BINS", "check_bin_rule", "rule_bin_count"]

MAX_BINS = 100_000  # computed counts
DRAWN_MAX_BINS = 10_000  # a drawn figure: every bin is a patch


def rule_bin_count(values: NDArray[np.float64], bins: str | int) -> float:
    """About how many bins numpy makes for ``bins`` over ``values``. Only the
    rules that can run away are estimated (numpy's formulas); others give 0."""
    if isinstance(bins, int):
        return float(bins)
    v = np.asarray(values, dtype=float).ravel()
    if bins not in ("fd", "scott", "auto") or v.size < 2:
        return 0.0
    span = float(np.ptp(v))
    if bins == "scott":
        width = float((24.0 * np.pi**0.5 / v.size) ** (1.0 / 3.0) * np.std(v))
    else:
        q75, q25 = np.percentile(v, [75, 25])
        width = float(2.0 * (q75 - q25) * v.size ** (-1.0 / 3.0))
        if bins == "auto":  # numpy bounds it by the Sturges width, and newer by sqrt's
            sturges = span / (np.log2(v.size) + 1.0)
            if np.lib.NumpyVersion(np.__version__) >= "2.1.0":
                width = max(width, span / np.sqrt(v.size) / 2.0)
            width = min(width, sturges) if width else sturges
    if not width > 0.0 or not np.isfinite(span):
        return 0.0  # numpy makes one bin, or refuses a non-finite range itself
    return float(np.ceil(span / width))


def check_bin_rule(values: NDArray[np.float64], bins: str | int) -> None:
    """``ValueError`` when ``bins`` asks for more bins than the cap: the drawn
    one inside a render, else the computed one."""
    limit = DRAWN_MAX_BINS if render_lock_is_held() else MAX_BINS
    count = rule_bin_count(values, bins)
    if count > limit:
        raise ValueError(
            f"bins {bins!r} gives {count:,.0f} bins here; at most {limit:,}. "
            "Choose a bin count."
        )
