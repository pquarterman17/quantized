"""The distribution a histogram or a CDF is fitted with: one maximum-likelihood call for both.

``scipy.stats.<dist>.fit`` with every parameter free is what the location-scale families
(``norm``, ``logistic``, ``laplace``, ``uniform``) always used. The four positive families
(:data:`POSITIVE_FAMILIES`: lognormal, exponential, Weibull, gamma) are fitted with the location
FIXED at 0, which is what the names mean in practice (a free location lets the fit slide the
curve off the data and gives parameters nobody can read), and they REFUSE a sample that has a
value at or below 0, with the reason, instead of letting scipy return a curve for a sample the
family cannot hold.

Pure scipy; the screen (``routes/statplots``) and the export (``figure_statplots``) both come here.
"""

from __future__ import annotations

from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

__all__ = ["FAMILY_NAMES", "POSITIVE_FAMILIES", "fit_distribution", "fit_param_names", "fit_note"]

# scipy name -> (the name a person reads, the parameters scipy returns, in order)
FAMILY_NAMES: dict[str, tuple[str, tuple[str, ...]]] = {
    "lognorm": ("lognormal", ("s", "loc", "scale")),
    "expon": ("exponential", ("loc", "scale")),
    "weibull_min": ("Weibull", ("c", "loc", "scale")),
    "gamma": ("gamma", ("a", "loc", "scale")),
}
POSITIVE_FAMILIES = tuple(FAMILY_NAMES)


def fit_distribution(v: NDArray[np.float64], dist: str) -> tuple[Any, tuple[float, ...]]:
    """``(frozen-less rv, params)`` of ``dist`` fitted to the finite sample ``v`` (maximum
    likelihood). Raises ``ValueError`` with the reason for an unknown name, a sample a positive
    family cannot hold (a value at or below 0) or a fit that gives no finite parameters."""
    rv = getattr(sps, dist, None)
    if not isinstance(rv, sps.rv_continuous):
        # A name like 'kstest' resolves to a plain function, not a distribution.
        raise ValueError(f"unknown distribution '{dist}'")
    if dist in POSITIVE_FAMILIES:
        low = float(np.min(v))
        if low <= 0.0:
            raise ValueError(
                f"the {FAMILY_NAMES[dist][0]} fit needs every value above 0 "
                f"(the smallest is {low:g})"
            )
        params = rv.fit(v, floc=0)
    else:
        params = rv.fit(v)
    if not all(np.isfinite(p) for p in params):
        raise ValueError(f"the {dist} fit did not converge on this sample")
    return rv, tuple(float(p) for p in params)


def fit_param_names(dist: str, n: int) -> tuple[str, ...]:
    """The parameter names of ``dist`` as scipy orders them (shapes, ``loc``, ``scale``)."""
    named = FAMILY_NAMES.get(dist)
    if named is not None and len(named[1]) == n:
        return named[1]
    return tuple(f"p{i + 1}" for i in range(n))


def fit_note(dist: str, params: list[float] | tuple[float, ...]) -> str:
    """The sentence under the plot that names the fit and its parameters, e.g.
    ``lognormal fit: s = 0.5, loc = 0, scale = 2`` (the screen's status line and the export's
    footnote say exactly this)."""
    name = FAMILY_NAMES.get(dist, (dist, ()))[0]
    pairs = ", ".join(
        f"{k} = {p:.6g}" for k, p in zip(fit_param_names(dist, len(params)), params, strict=True)
    )
    return f"{name} fit: {pairs}"
