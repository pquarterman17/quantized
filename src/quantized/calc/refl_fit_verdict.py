r"""Does the fitted model describe the data? (reflectivity fit result honesty)

Pure calc layer. ``success`` from the optimiser only says it STOPPED normally
(a local minimum, or the step limit). A fit that stopped normally in a wrong
minimum has a large chi-squared and, before this module, was still shown as
"converged". This module is the ONE place that judges the fit's quality; the
UI renders ``verdict`` and never re-derives it.

The rule (chosen from statistics, not from a table of examples)
----------------------------------------------------------------
With real per-point uncertainties (``weighting="dr"``) and a correct model,
chi2 follows a chi-squared distribution with ``dof = n_points - n_free``
degrees of freedom (mean ``dof``, variance ``2*dof``). The fit is flagged
"poor" when the probability of a chi2 at least this large, for a CORRECT
model, is below ``POOR_P`` = 0.01. In reduced terms that is about
``1 + 2.33*sqrt(2/dof)`` for large ``dof`` (250 points, 9 free -> 1.22; 250
points, 2 free -> 1.21; 40 points -> 1.5). Why 1 %: a correct fit is wrongly
flagged one time in a hundred (a cheap false alarm: the text says so and
offers a re-run), while a wrong minimum at reduced chi2 1.3 on a 250-point
curve is 3.4 sigma out and is flagged. A fixed "reduced chi2 > 2" limit would
miss that case on long data sets and cry wolf on short ones.

A weaker, ``ADVISE_P`` = 0.2 line (reduced chi2 about 1.09 at 240 degrees of
freedom) does not change the status but recommends trying several starting
points: a local optimiser cannot prove it found the best minimum, and a
near-degenerate wrong minimum can sit just under the "poor" line. The advice is
also given for any fit with two or more free thicknesses (the thickness
landscape is multi-modal: each fringe order is a minimum), even a good-looking
one.

Without real uncertainties (``"log"`` weighting; the sum of squares is not a
chi-square) nothing can be judged: the status is ``"unchecked"`` and the
verdict says so, instead of calling the fit good.
"""

from __future__ import annotations

from typing import Any

from scipy.special import gammaincc, gammainccinv

__all__ = ["ADVISE_P", "POOR_P", "chi2_limit", "chi2_sf", "fit_verdict"]

POOR_P = 0.01
ADVISE_P = 0.2


def chi2_sf(chi2: float, dof: int) -> float:
    """P(chi-squared with ``dof`` degrees of freedom >= ``chi2``)."""
    return float(gammaincc(dof / 2.0, max(chi2, 0.0) / 2.0))


def chi2_limit(dof: int, p: float = POOR_P) -> float:
    """The REDUCED chi2 whose upper-tail probability is ``p`` at ``dof``."""
    return float(2.0 * gammainccinv(dof / 2.0, p) / dof)


def fit_verdict(*, chi2: float | None, n_points: int, n_free: int,
                thickness_free: int = 0) -> dict[str, Any]:
    """The judgement for one finished fit.

    Keys: ``status`` ("good" | "poor" | "unchecked"), ``reduced_chi2``,
    ``dof``, ``p_value`` (upper tail, None unchecked), ``limit`` (the reduced
    chi2 above which the status is "poor"), ``advise_multistart`` (bool),
    ``message`` (plain words for the user) and ``advice`` (or None).
    """
    dof = max(n_points - n_free, 1)
    base: dict[str, Any] = {"dof": dof, "limit": chi2_limit(dof), "p_poor": POOR_P}
    if chi2 is None:
        return {**base, "status": "unchecked", "reduced_chi2": None, "p_value": None,
                "advise_multistart": thickness_free >= 2,
                "message": ("Goodness of fit is not judged: log weighting has no real "
                            "uncertainties, so no chi-squared exists."),
                "advice": _ADVICE_LOCAL if thickness_free >= 2 else None}
    red = chi2 / dof
    p = chi2_sf(chi2, dof)
    status = "poor" if p < POOR_P else "good"
    advise = status == "poor" or p < ADVISE_P or thickness_free >= 2
    if status == "poor":
        message = (
            f"The model does not describe the data: reduced chi-squared is {red:.2f}, "
            f"about 1 is expected and {base['limit']:.2f} is the limit for {dof} degrees "
            f"of freedom (a correct model exceeds it in fewer than "
            f"{POOR_P:.0%} of fits). Either the model is wrong or the fit stopped in "
            "a wrong minimum, or the uncertainties are too small."
        )
    else:
        message = (
            f"Consistent with the data within its uncertainties: reduced chi-squared "
            f"{red:.2f} (limit {base['limit']:.2f} for {dof} degrees of freedom)."
        )
        if p > 1.0 - POOR_P:
            message += " It is lower than chance allows: the uncertainties may be over-estimated."
    advice = None
    if advise:
        advice = (
            "Try several starting points: this fit is a single local search"
            + (" and its chi-squared is high." if status == "poor" else
               (" and its chi-squared is above 1 by more than noise alone makes likely."
                if p < ADVISE_P else
                " in a model with several free thicknesses, which can end in a wrong "
                " fringe order."))
        )
    return {**base, "status": status, "reduced_chi2": red, "p_value": p,
            "advise_multistart": advise, "message": message, "advice": advice}


_ADVICE_LOCAL = (
    "Try several starting points: this is a single local search in a model with "
    "several free thicknesses, which can end in a wrong fringe order."
)
