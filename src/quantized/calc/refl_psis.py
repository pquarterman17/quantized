"""Pareto smoothed importance sampling (Vehtari, Simpson, Gelman, Yao and Gabry, JMLR 25 (2024)).

Pure calc layer. The largest importance weights are replaced by the expected order statistics of
a generalised Pareto distribution fitted to them (Zhang and Stephens, Technometrics 51, 316
(2009)), and its shape ``k`` says whether the sample can be used at all: below 0.5 the weights
have a variance, up to 0.7 the smoothed estimate is still reliable, above 0.7 it is not.
"""

from __future__ import annotations

import math

import numpy as np
from numpy.typing import NDArray

__all__ = ["K_BAD", "K_ROUGH", "judged_k", "psis", "systematic_resample"]

F64 = NDArray[np.float64]
K_ROUGH = 0.5
K_BAD = 0.7
#: A sample whose largest weight is at most this many mean weights has no tail to speak of.
FLAT_RATIO = 10.0


def _gpd_fit(y: F64) -> tuple[float, float]:
    """``(k, sigma)`` of exceedances ``y`` (positive, ascending)."""
    n = y.size
    m = 30 + int(math.sqrt(n))
    quarter = float(y[max(int(n / 4 + 0.5) - 1, 0)])
    b = 1.0 / y[-1] + (1.0 - np.sqrt(m / (np.arange(1, m + 1) - 0.5))) / (3.0 * quarter)
    k = np.log1p(-b[:, None] * y).mean(axis=1)
    profile = n * (np.log(-b / k) - k - 1.0)
    with np.errstate(over="ignore"):
        w = 1.0 / np.exp(profile[None, :] - profile[:, None]).sum(axis=1)
    b_hat = float(np.sum(b * w) / np.sum(w))
    k_hat = float(np.log1p(-b_hat * y).mean())
    sigma = -k_hat / b_hat
    return (k_hat * n + 5.0) / (n + 10), sigma  # the weak prior of the paper


def psis(log_w: F64) -> tuple[F64, float]:
    """``(weights summing to 1, k)`` from log importance ratios (``-inf`` is weight 0).
    ``k`` is ``inf`` when there are too few ratios to fit a tail."""
    lw = np.asarray(log_w, dtype=float)
    out = np.zeros(lw.size)
    ok = np.flatnonzero(np.isfinite(lw))
    if ok.size == 0:
        return out, math.inf
    v = lw[ok] - float(lw[ok].max())
    tail = int(math.ceil(min(0.2 * v.size, 3.0 * math.sqrt(v.size))))
    k = math.inf
    if tail >= 5 and v.size > tail:
        order = np.argsort(v, kind="stable")
        cut = math.exp(float(v[order[-tail - 1]]))
        top = order[-tail:]
        y = np.exp(v[top]) - cut
        if float(y[-1]) <= 0.0:
            k = -math.inf  # the largest weights are all the same: no tail at all
        else:
            y = np.maximum(y, float(y[-1]) * 1e-12)
            k, sigma = _gpd_fit(y)
            p = (np.arange(tail) + 0.5) / tail
            if math.isfinite(k) and math.isfinite(sigma) and sigma > 0 and abs(k) > 1e-12:
                smooth = cut + sigma * np.expm1(-k * np.log1p(-p)) / k
                v[top] = np.log(np.minimum(smooth, 1.0))  # never above the largest raw one
    w = np.exp(v)
    out[ok] = w / w.sum()
    return out, k


def judged_k(weights: F64, k: float) -> float:
    """The tail shape a sample is judged by: ``k``, except that weights which are nearly all
    equal (largest at most :data:`FLAT_RATIO` mean weights) cannot be dominated by their tail,
    whatever shape a fit to their top few hundred finds. A proposal that matches the posterior
    gives a step in the weights that such a fit reads as heavy: measured, k of 0.8 to 1.6 on
    samples with 7000 effective draws of 10000."""
    used = weights[weights > 0]
    flat = used.size > 0 and float(used.max()) * used.size <= FLAT_RATIO
    return min(k, 0.0) if flat else k


def systematic_resample(weights: F64, n: int, rng: np.random.Generator) -> NDArray[np.intp]:
    """``n`` indices drawn in proportion to ``weights`` (which sum to 1), with the least noise a
    resampling can have: one uniform offset on an even grid."""
    grid = (rng.random() + np.arange(n)) / n
    return np.asarray(np.minimum(np.searchsorted(np.cumsum(weights), grid), weights.size - 1),
                      dtype=np.intp)
