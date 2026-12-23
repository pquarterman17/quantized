"""Small pieces of the DREAM run (``calc.refl_dream``): is this the fit it is asked about, and
how its numbers are reported. Pure calc layer."""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

__all__ = ["check_reproduces", "finite", "interval"]

#: Relative difference in chi-squared up to which a rebuilt model counts as the saved fit's.
REPRODUCE_TOL = 1e-3


def check_reproduces(residuals: NDArray[np.float64], expect_chi2: float | None) -> float:
    """The chi-squared of the model at the fitted values; ``ValueError`` when it is not the
    fit's own (``expect_chi2``, None = nothing to compare with).

    The model rebuilt for sampling must BE the fit it is asked about: another stack or a
    missing scale would give the posterior of something else without a word."""
    start = float(np.sum(residuals ** 2))
    if expect_chi2 is not None and not (
        abs(start - expect_chi2) <= REPRODUCE_TOL * max(abs(expect_chi2), 1e-12)
    ):
        raise ValueError(
            f"this model does not reproduce the saved fit (chi-squared {start:.4g} here, "
            f"{expect_chi2:.4g} saved), so its uncertainty would be that of another model: "
            "fit again, then estimate it"
        )
    return start


def finite(x: float) -> float | None:
    return float(x) if math.isfinite(float(x)) else None


def interval(col: NDArray[np.float64], lo: float, hi: float) -> list[float]:
    a, b = np.percentile(col, [lo, hi])
    return [float(a), float(b)]
