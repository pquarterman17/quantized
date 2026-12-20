"""Is the strongest reflectivity-FFT peak the film, or only a distance inside it?

Each FFT peak is a distance between two interfaces. A single film has one such
distance (its thickness); a stack of layers has one per pair of interfaces, and
the strongest peak is often one layer or a partial sum, not the whole film.
Measured on Parratt simulations (neutron and X-ray, one to three layers, clean
and with resolution and counting noise) and on the real sets in the corpus
(``tests/test_refl_fft_film.py``):

* a single film keeps its peak when the top of the Q range is cut (spread under
  1 % across the cuts at 100, 85 and 70 % of the range);
* real multilayers move: the nickelate film 12.3, 13.5, 15.9 nm (spread 25 %;
  truth 15.8 nm), the Si/YIG/Co stacks 28, 34, 41 nm;
* peaks that are not overtones of the strongest one (the verdict is not
  ``single_film``) mark a stack, but some stacks (a thin cap on a thick layer)
  look exactly like one film in the FFT: that is said in the message.

So the strongest peak is reported as the film thickness only when the verdict is
one film AND it does not move with the Q cut AND the fringe modes agree. Otherwise
it is reported as a distance between two interfaces that may be part of the film.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["CUT_FRACTIONS", "STABLE_SPREAD", "film_claim", "cut_tops"]

_FloatArray = NDArray[np.float64]
CUT_FRACTIONS = (1.0, 0.85, 0.70)  # the Q range kept: all, 85 %, 70 %
STABLE_SPREAD = 0.10  # the strongest peak moves by at most 10 % of itself across the cuts


def cut_tops(
    q: _FloatArray, r: _FloatArray, top_of: Callable[[_FloatArray, _FloatArray], float | None]
) -> list[float | None]:
    """The strongest peak with the top of the Q range cut to each fraction of the range."""
    lo, hi = float(q.min()), float(q.max())
    out: list[float | None] = []
    for f in CUT_FRACTIONS:
        keep = q <= lo + f * (hi - lo)
        if int(keep.sum()) < 10:
            out.append(None)
            continue
        try:
            out.append(top_of(q[keep], r[keep]))
        except ValueError:
            out.append(None)
    return out


def film_claim(
    top_nm: float | None,
    tops: list[float | None],
    verdict: str,
    modes_agree: bool,
    n_peaks: int,
) -> dict[str, Any]:
    """The claim the strongest peak may make: ``one_film`` or ``interface_distance``."""
    found = [t for t in tops if t is not None]
    spread = (max(found) - min(found)) / float(np.median(found)) if len(found) >= 2 else None
    reasons: list[str] = []
    if verdict != "single_film":
        reasons.append("the peaks are not one film's overtones")
    if spread is None or spread > STABLE_SPREAD:
        reasons.append("the peak moves when the top of the Q range is cut")
    if not modes_agree:
        reasons.append("the fringe modes do not agree")
    claim = "one_film" if not reasons and top_nm is not None else "interface_distance"
    cuts = ", ".join("none" if t is None else f"{t:.3g}" for t in tops)
    message = None
    if claim == "interface_distance" and top_nm is not None:
        message = (
            f"The strongest peak, {top_nm:.3g} nm, is the distance between two interfaces. "
            "It may be only part of the film: " + "; ".join(reasons) + ". "
            f"With the Q range cut to 100, 85 and 70 %: {cuts} nm. "
            "Fit a layer model in Reflectivity > Fit for the film thickness."
        )
    return {
        "claim": claim,
        "film_thickness_nm": top_nm if claim == "one_film" else None,
        "strongest_peak_nm": top_nm,
        "cut_fractions": list(CUT_FRACTIONS),
        "cut_tops_nm": tops,
        "spread_fraction": spread,
        "n_peaks": n_peaks,
        "reasons": reasons,
        "message": message,
    }
