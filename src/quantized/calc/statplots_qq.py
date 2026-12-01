"""Q-Q plot options: the reference line and the confidence band (pure numpy / scipy).

``calc.statplots.qq_plot`` pairs the sorted sample with the theoretical quantiles
``theo`` of a location-scale distribution (Blom positions). This module holds what
can be drawn around those points, each opt-in (the default is the least-squares
line and no band, as before):

Reference line, ``data = intercept + slope * theo``
  - ``ls``: ordinary least squares of the sample on ``theo`` (``scipy.stats.linregress``);
  - ``quartile``: the line through the sample's and the distribution's first and third
    quartiles, the sample's by numpy's linear-interpolation percentile (R ``qqline``
    default, type 7, and Origin's Q-Q line family);
  - ``moment``: ``mean + sd * z`` for the standard distribution scaled to the sample's
    mean and (n - 1) standard deviation: ``slope = sd / std(dist)``,
    ``intercept = mean - slope * mean(dist)``. This is what Origin's normal Q-Q plot
    draws (ledger F-148: its expected values are exactly ``mean + sd * Blom z``).

Confidence band, pointwise at each point's own ``theo`` (level in (0, 1), default 0.95)
  - ``order`` (any distribution): the percentile band of the order statistics. The
    ``i``-th of ``n`` uniform order statistics is ``Beta(i, n - i + 1)``; its
    ``(1 -/+ level) / 2`` quantiles ``u`` are mapped through the reference
    distribution and the line, ``edge_i = intercept + slope * ppf(u)``
    (``scipy.stats.beta`` and the distribution's ``ppf``);
  - ``wald`` (normal only, and only with the ``moment`` line it is derived for): Origin's band.
    Origin draws it as a VERTICAL interval about ``y = x`` at each sample value ``t``
    (sample on X, expected value ``mean + sd * z`` on Y): ``y = t -/+ s * Z * sqrt(1/n + u**2 /
    (2 n - 3))``, ``u = (t - mean) / s``, ``Z`` the normal ``(1 + level) / 2`` quantile, ``s``
    the (n - 1) standard deviation. Decoded from Origin 2026b (specimen ``qq``): the file's 51
    band rows reproduce to 1e-9. Here it is the same curve, at each sorted sample value, in the
    plot's own units: ``z = u -/+ Z * sqrt(1/n + u**2 / (2 n - 3))``, returned with
    ``axis="sample"`` (the edge is on the theoretical axis, at the sample value): never the
    horizontal interval at a fixed quantile, which is a different curve (up to 0.14 s apart).

Every refusal is one predicate, :func:`check_qq_options`, which the screen's route and the
export route both call.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

__all__ = [
    "QQ_BANDS",
    "QQ_LINES",
    "band_edges",
    "check_qq_options",
    "line_r_squared",
    "reference_line",
    "wald_half_width",
]

QQ_LINES = ("ls", "quartile", "moment")
QQ_BANDS = ("order", "wald")


def check_qq_options(dist: str, line: str, band: str | None, level: float) -> None:
    """Raise ``ValueError`` (the reason) when the option set cannot be drawn."""
    if line not in QQ_LINES:
        raise ValueError(f"line must be one of {QQ_LINES}")
    if band is not None and band not in QQ_BANDS:
        raise ValueError(f"band must be one of {QQ_BANDS}")
    if band is not None and not (isinstance(level, int | float) and 0.0 < level < 1.0):
        raise ValueError("band level must be strictly between 0 and 1")
    if band == "wald" and line != "moment":
        raise ValueError(
            "the normal-theory (Wald) band is derived for the mean-and-SD line: pick that line"
        )
    if band == "wald" and dist != "norm":
        raise ValueError(
            "the normal-theory (Wald) band is defined for the normal distribution only"
        )


def reference_line(
    theo: NDArray[np.float64], ordered: NDArray[np.float64], rv: Any, line: str
) -> tuple[float, float]:
    """``(slope, intercept)`` of the chosen reference line (module docstring)."""
    if line == "ls":
        slope, intercept, *_ = sps.linregress(theo, ordered)
        return float(slope), float(intercept)
    if line == "quartile":
        d1, d3 = np.percentile(ordered, [25, 75])
        t1, t3 = (float(t) for t in rv.ppf([0.25, 0.75]))
        if not t3 > t1:
            raise ValueError("the quartile line needs distinct theoretical quartiles")
        slope = float(d3 - d1) / (t3 - t1)
        return slope, float(d1) - slope * t1
    # moment
    spread = float(rv.std())
    if not (math.isfinite(spread) and spread > 0.0):
        raise ValueError("the mean / SD line needs a distribution with a finite variance")
    slope = float(np.std(ordered, ddof=1)) / spread
    return slope, float(np.mean(ordered)) - slope * float(rv.mean())


def line_r_squared(
    theo: NDArray[np.float64], ordered: NDArray[np.float64], slope: float, intercept: float
) -> float:
    """R^2 of the DRAWN line: ``1 - SSR / SST`` of the sample about ``intercept + slope * theo``.
    For the least-squares line this is ``linregress``'s ``r**2``; for the quartile and mean-and-SD
    lines it is lower (and can be negative), never the least-squares value. A sample with no
    spread has none: 0.0."""
    sst = float(np.sum(np.square(ordered - np.mean(ordered))))
    if not sst > 0.0:
        return 0.0
    ssr = float(np.sum(np.square(ordered - (intercept + slope * theo))))
    return 1.0 - ssr / sst


def wald_half_width(z: NDArray[np.float64], n: int, sd: float, level: float) -> NDArray[np.float64]:
    """Half width of the normal-theory band at standard quantiles ``z`` (module docstring)."""
    crit = float(sps.norm.ppf(0.5 + level / 2.0))
    return np.asarray(crit * sd * np.sqrt(1.0 / n + np.square(z) / (2.0 * n - 3.0)), dtype=float)


def band_edges(
    theo: NDArray[np.float64],
    ordered: NDArray[np.float64],
    rv: Any,
    slope: float,
    intercept: float,
    method: str,
    level: float,
) -> tuple[list[float], list[float], str]:
    """``(lower, upper, axis)``: ``axis="theory"``, sample-quantile edges at each point's ``theo``
    (``order``); ``axis="sample"``, theoretical-axis edges at each sorted sample value
    (``wald``)."""
    n = int(theo.size)
    axis = "theory"
    if method == "wald":
        axis = "sample"
        u = (ordered - intercept) / slope
        half = np.asarray(
            sps.norm.ppf(0.5 + level / 2.0) * np.sqrt(1.0 / n + np.square(u) / (2.0 * n - 3.0)),
            dtype=float,
        )
        lower, upper = u - half, u + half
    else:
        i = np.arange(1, n + 1, dtype=float)
        tail = (1.0 - level) / 2.0
        lo = np.asarray(rv.ppf(sps.beta.ppf(tail, i, n - i + 1.0)), dtype=float)
        hi = np.asarray(rv.ppf(sps.beta.ppf(1.0 - tail, i, n - i + 1.0)), dtype=float)
        lower, upper = intercept + slope * lo, intercept + slope * hi
    if not (np.all(np.isfinite(lower)) and np.all(np.isfinite(upper))):
        raise ValueError("the confidence band is not finite for this distribution")
    return [float(v) for v in lower], [float(v) for v in upper], axis
