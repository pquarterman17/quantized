"""Small pieces of the DREAM run (``calc.refl_dream``): is this the fit it is asked about, and
how its numbers are reported. Pure calc layer."""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np
from numpy.typing import NDArray

from quantized.calc.refl_fit_verdict import chi2_limit

__all__ = ["MISFIT_P", "MISFIT_REDUCED", "STRAY_SHARE", "check_reproduces", "finite", "interval",
           "misfit", "stray"]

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
#: Share of the kept draws with no posterior weight above which the run says so (one chain
#: in ten held elsewhere is 0.1).
STRAY_SHARE = 0.05


def misfit(chi2: float, n_points: int, n_free: int,
           channels: Sequence[tuple[str, float, int]] = ()) -> dict[str, float | int | str] | None:
    """What to say when even the best draw is far from the data, else None.

    ``channels`` holds ``(name, chi2, points)`` of each channel at that draw: one that is not
    described at all can hide among many good points, so each is also judged on its own,
    against its chance limit scaled by the reduced chi-squared of the others: error bars that
    are too small everywhere are the pooled test's business, not one channel's."""
    dof = max(n_points - n_free, 1)
    judged = [("", chi2, n_points, dof, max(MISFIT_REDUCED, chi2_limit(dof, MISFIT_P)))]
    if len(channels) > 1:
        for name, c, n in channels:
            if n > 0:  # scaled by the OTHER channels: a bad one must not raise its own limit
                rest = (chi2 - c) / max(n_points - n, 1)
                scale = rest if math.isfinite(rest) and rest > 1.0 else 1.0
                judged.append((name, c, n, n,
                               max(MISFIT_REDUCED, scale * chi2_limit(n, MISFIT_P))))
    for name, total, count, free, limit in judged:
        reduced = total / free
        if math.isfinite(total) and reduced > limit:
            where = f"At the best draw of this run, channel {name}" if name else (
                "The best draw this run found")
            advice = (
                "the model or a starting value is wrong, the sampler is in a wrong solution, "
                "or the error bars are far too small.")
            says = (f"That channel is not described within its error bars: {advice}" if name else
                    "No draw describes the data within its error bars, so these intervals are "
                    f"not the uncertainty of a model that fits it: {advice}")
            return {
                "chi2": float(total), "n_points": count, "reduced_chi2": float(reduced),
                "limit": float(limit), **({"channel": name} if name else {}),
                "message": (
                    f"{where} has chi-squared {total:.4g} on {count} points (reduced "
                    f"{reduced:.3g}; about 1 is expected, {limit:.3g} is the limit here). {says}"
                ),
            }
    return None


def stray(draws: NDArray[np.float64], best: float, n_points: int,
          n_free: int) -> dict[str, float | int | str] | None:
    """What to say when part of the draws fit far worse than the best one, else None.

    ``draws`` holds the chi-squared of every kept draw. In a sampled posterior a draw is
    about ``n_free`` above the best; one beyond the value chi-squared with ``n_free`` degrees
    of freedom passes once in a million has no weight, so a share of them means chains held
    in a worse solution. R-hat cannot see that when most of them are held there."""
    margin = n_free * chi2_limit(n_free, MISFIT_P)
    far = draws[draws > best + margin]
    share = far.size / max(draws.size, 1)
    if share <= STRAY_SHARE:
        return None
    typical = float(np.median(far))
    return {
        "chi2": typical, "n_points": n_points,
        "reduced_chi2": typical / max(n_points - n_free, 1), "limit": float(best + margin),
        "stray": float(share),
        "message": (
            f"{share:.0%} of the draws have a chi-squared far above the best one found "
            f"(typically {typical:.4g} against {best:.4g}), which the data rule out: chains "
            "are held in a worse solution, so the medians and intervals can be wrong even "
            "where the chains agree. Sample longer, or fit from several starting points and "
            "estimate again."
        ),
    }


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
