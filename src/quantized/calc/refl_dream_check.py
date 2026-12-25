"""Small pieces of the DREAM run (``calc.refl_dream``): is this the fit it is asked about, and
how its numbers are reported. Pure calc layer."""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_fit_verdict import chi2_limit

__all__ = ["MISFIT_P", "MISFIT_REDUCED", "check_reproduces", "finite", "interval", "misfit"]

#: Relative difference in chi-squared up to which a rebuilt model counts as the saved fit's.
REPRODUCE_TOL = 1e-3

#: A run's best draw does not describe the data when its reduced chi-squared is over BOTH of
#: these. The posterior takes dR at its word, so a reduced chi-squared of r says the error
#: bars are too small by sqrt(r), or the model is wrong: 4 is a factor of 2, well past the
#: slightly optimistic error bars of an ordinary good fit (the fit's own "poor" verdict and
#: the misfit factor beside the intervals already cover those). The second is the value a
#: correct model exceeds once in a million, which is the larger of the two only for very few
#: degrees of freedom (dof below about 15), where chance alone reaches 4.
MISFIT_REDUCED = 4.0
MISFIT_P = 1e-6


def misfit(chi2: float, n_points: int, n_free: int,
           channels: Sequence[tuple[str, float, int]] = ()) -> dict[str, float | int | str] | None:
    """What to say when even the best draw is far from the data, else None.

    ``channels`` holds ``(name, chi2, points)`` of each channel at that draw: one that is not
    described at all can hide among many good points, so each is also judged on its own,
    against its chance limit scaled by the pooled reduced chi-squared: error bars that are
    too small everywhere are the pooled test's business, not one channel's."""
    dof = max(n_points - n_free, 1)
    pooled = max(chi2 / dof, 1.0) if math.isfinite(chi2) else 1.0
    judged = [("", chi2, n_points, dof, max(MISFIT_REDUCED, chi2_limit(dof, MISFIT_P)))]
    if len(channels) > 1:
        judged += [(name, c, n, n, max(MISFIT_REDUCED, pooled * chi2_limit(n, MISFIT_P)))
                   for name, c, n in channels if n > 0]
    for name, total, count, free, limit in judged:
        reduced = total / free
        if math.isfinite(total) and reduced > limit:
            where = f"At the best draw of this run, channel {name}" if name else (
                "The best draw this run found")
            return {
                "chi2": float(total), "n_points": count, "reduced_chi2": float(reduced),
                "limit": float(limit), **({"channel": name} if name else {}),
                "message": (
                    f"{where} has chi-squared {total:.4g} on {count} points (reduced "
                    f"{reduced:.3g}; about 1 is expected, {limit:.3g} is the limit here). No "
                    "draw describes the data within its error bars, so these intervals are not "
                    "the uncertainty of a model that fits it: the model or a starting value is "
                    "wrong, the sampler is in a wrong solution, or the error bars are far too "
                    "small."
                ),
            }
    return None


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
