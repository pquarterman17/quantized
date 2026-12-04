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

import math
from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

__all__ = ["FAMILY_NAMES", "POSITIVE_FAMILIES", "fit_distribution", "fit_note"]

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


# dist -> (the name a person reads, how the scipy parameters read as the user's own: a list of
# (label, function of the scipy params)). A location fixed at 0 is never shown.
_READ: dict[str, tuple[str, tuple[tuple[str, Callable[[Sequence[float]], float]], ...]]] = {
    "norm": ("normal", (("mean", lambda p: p[0]), ("SD", lambda p: p[1]))),
    "logistic": ("logistic", (("location", lambda p: p[0]), ("scale", lambda p: p[1]))),
    "laplace": ("Laplace", (("location", lambda p: p[0]), ("scale", lambda p: p[1]))),
    "uniform": ("uniform", (("from", lambda p: p[0]), ("to", lambda p: p[0] + p[1]))),
    "lognorm": (
        "lognormal",
        (("mean of ln x", lambda p: math.log(p[2])), ("SD of ln x", lambda p: p[0])),
    ),
    "expon": ("exponential", (("mean", lambda p: p[1]), ("rate", lambda p: 1.0 / p[1]))),
    "gamma": ("gamma", (("shape", lambda p: p[0]), ("scale", lambda p: p[2]))),
    "weibull_min": ("Weibull", (("shape", lambda p: p[0]), ("scale", lambda p: p[2]))),
}


def fit_note(dist: str, params: Sequence[float]) -> str:
    """The sentence under the plot that names the fit and its parameters by the names a user knows
    (``lognormal fit: mean of ln x = 0.6931, SD of ln x = 0.5``), four significant digits; the
    screen's status line and the export's footnote say exactly this. A family not listed falls back
    to scipy's own parameter order."""
    read = _READ.get(dist)
    if read is None:
        pairs = ", ".join(f"p{i + 1} = {p:.4g}" for i, p in enumerate(params))
        return f"{dist} fit: {pairs}"
    name, fields = read
    return f"{name} fit: " + ", ".join(f"{k} = {f(params):.4g}" for k, f in fields)
