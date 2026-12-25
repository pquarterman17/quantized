"""The statistics box of a Q-Q plot: mean, SD, N, the Anderson-Darling statistic and its p-value.

The export twin of ``frontend/src/lib/statQQBox.ts``; both read the same formulas and print the
same text, pinned by ``tests/fixtures/wire/stat_qq_box.json``:

- mean, and the SD with the ``n - 1`` denominator;
- ``A2``, the Anderson-Darling statistic for normality with the mean and SD estimated from the data
  (Stephens 1974; the same number as ``scipy.stats.anderson(x, "norm").statistic``);
- the p-value from ``A*2 = A2 (1 + 0.75/n + 2.25/n^2)`` by D'Agostino & Stephens (1986), Goodness-
  of-fit techniques, table 4.9 (case 3, as in R's ``nortest::ad.test``). It needs ``n >= 8``.

The test is the normality test: for another distribution the box says so instead of a number.
On a log value axis the plot is the log-normal one, so the test is of ln(value) (lognormality) and
its lines say ``(ln x)``; the mean, SD and N stay those of the values.
"""

from __future__ import annotations

import math
import re
from collections.abc import Sequence

import numpy as np
from scipy.special import log_ndtr

__all__ = ["AD_MIN_N", "QQ_STAT_ROWS", "ad_p_value", "anderson_darling_a2", "qq_stats_lines"]

QQ_STAT_ROWS = ("mean", "sd", "n", "ad", "p")
AD_MIN_N = 8


def anderson_darling_a2(x: Sequence[float]) -> float:
    """``A2`` of a sample for the normal with the sample's own mean and SD (``n >= 3``)."""
    v = np.sort(np.asarray(x, dtype=float))
    n = v.size
    z = (v - v.mean()) / v.std(ddof=1)
    # log Phi(z) and log(1 - Phi(z)): stable far into the tails
    lo = log_ndtr(z)
    hi = log_ndtr(-z)[::-1]
    i = np.arange(1, n + 1)
    return float(-n - np.sum((2 * i - 1) * (lo + hi)) / n)


def ad_p_value(a2: float, n: int) -> float:
    """The p-value of ``A2`` (normal, parameters estimated), D'Agostino & Stephens table 4.9."""
    a = a2 * (1 + 0.75 / n + 2.25 / (n * n))
    if a < 0.2:
        return 1 - math.exp(-13.436 + 101.14 * a - 223.73 * a * a)
    if a < 0.34:
        return 1 - math.exp(-8.318 + 42.796 * a - 59.938 * a * a)
    if a < 0.6:
        return math.exp(0.9177 - 4.279 * a - 1.38 * a * a)
    if a < 10:
        return math.exp(1.2937 - 5.709 * a + 0.0186 * a * a)
    return 3.7e-24


def _num(v: float) -> str:
    """Four significant digits, written out (no exponent down to 1e-6), as the screen's ``fmt4``."""
    if v == 0:
        return "0"
    if abs(v) < 1e-6:
        return re.sub(r"e([+-])0*(\d)", r"e\1\2", f"{v:.3e}")
    return np.format_float_positional(float(f"{v:.4g}"), trim="-")


def qq_stats_lines(
    obs: Sequence[float], rows: Sequence[str], dist: str, log: bool = False
) -> list[str]:
    """The text lines of ``rows`` (a subset of ``QQ_STAT_ROWS``, drawn in this order)."""
    v = [float(o) for o in obs if math.isfinite(float(o))]
    n = len(v)
    out: list[str] = []
    want = [r for r in QQ_STAT_ROWS if r in rows]
    mean = sum(v) / n if n else math.nan
    sd = float(np.std(v, ddof=1)) if n > 1 else math.nan
    for r in want:
        if r == "mean":
            out.append(f"Mean = {_num(mean)}")
        elif r == "sd":
            out.append("SD = " + (_num(sd) if math.isfinite(sd) else "n/a"))
        elif r == "n":
            out.append(f"N = {n}")
    if "ad" in want or "p" in want:
        if dist != "norm":
            out.append("A-D, p: normal distribution only")
        elif n < AD_MIN_N:
            out.append(f"A-D, p: need N >= {AD_MIN_N}")
        elif not sd > 0:
            out.append("A-D, p: all values are equal")
        else:
            a2 = anderson_darling_a2([math.log(o) for o in v] if log else v)
            p = ad_p_value(a2, n)
            of = " (ln x)" if log else ""
            if "ad" in want:
                out.append(f"A-D{of} = {_num(a2)}")
            if "p" in want:
                out.append(f"p{of} < 0.001" if p < 0.001 else f"p{of} = {p:.3f}")
    return out
