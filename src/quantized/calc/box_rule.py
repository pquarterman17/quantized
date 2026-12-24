"""The numbers of a box: one quantile rule and one whisker rule, as plain data.

``statplots.box_stats`` is the ONE place a box's quartiles, whisker ends and outliers are
computed; this module holds the two rules it takes. ``frontend/src/lib/boxRule.ts`` is the
TypeScript twin and ``tests/fixtures/wire/box_rule.json`` holds both to the same numbers
(Origin's own read-back of its percentile methods, and the whisker rules).

A rule is a dict ``{"quantile": ..., "whisker": ..., "k": ..., "lo": ..., "hi": ...}``; every
key is optional and the empty rule is today's default (``linear`` quartiles, 1.5 x IQR
whiskers), so a user's own data keep their numbers.

The box edges are the ``box_lo`` and ``box_hi`` percentiles (25 and 75 by default); the box, the
IQR the ``iqr`` whiskers and the outlier fences are measured from them; the median stays the 50th.

Quantile rules (``p`` percent of ``n`` sorted values ``x``; ``t = n p / 100``, ``j = floor(t)``,
``g = t - j``, ranks clamped to ``1..n``):

- ``linear``: numpy's default (matplotlib's boxplot); the default for a user's own data.
- ``avg``: Origin's default, "EDF with averaging": the mean of ``x[j]`` and ``x[j+1]`` when
  ``g == 0``, else ``x[j+1]``.
- ``nearest``: Origin's nearest rank, ``x[round(t)]``, a tie at one half going to the even rank.
- ``edf``: the empirical distribution function: ``x[j]`` when ``g == 0``, else ``x[j+1]``.
- ``weibull``: weighted ``(n + 1) p``: ``x[j] + g (x[j+1] - x[j])`` with ``t = (n + 1) p / 100``.
- ``np``: weighted ``n p``: the same interpolation with ``t = n p / 100``.

Whisker rules: ``iqr`` (the most extreme datum within ``k`` x IQR of the box; ``k`` 1.5),
``range`` (min to max), ``pct`` (the ``lo`` and ``hi`` percentiles, 5 and 95 by default),
``sd`` and ``se`` (mean +/- ``k`` x SD or x SE; ``k`` 1), ``none`` (the whiskers rest on the box).
Every rule but ``range`` and ``none`` draws the data beyond the whiskers as outliers.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

__all__ = ["BOX_QUANTILES", "BOX_WHISKERS", "check_rule", "default_k", "percentile", "whiskers"]

BOX_QUANTILES = ("linear", "avg", "nearest", "edf", "weibull", "np")
BOX_WHISKERS = ("iqr", "range", "pct", "sd", "se", "none")
_EPS = 1e-12


def default_k(whisker: str) -> float:
    """The coefficient a whisker rule draws with when none is given: 1.5 x IQR, 1 x SD, 1 x SE."""
    return 1.0 if whisker in ("sd", "se") else 1.5


def check_rule(rule: dict[str, Any] | None) -> dict[str, Any]:
    """The rule with its defaults filled in; a wrong name or number is a ``ValueError``."""
    r = dict(rule or {})
    q, w = r.get("quantile", "linear"), r.get("whisker", "iqr")
    if q not in BOX_QUANTILES:
        raise ValueError(f"unknown quantile rule {q!r}; one of {', '.join(BOX_QUANTILES)}")
    if w not in BOX_WHISKERS:
        raise ValueError(f"unknown whisker rule {w!r}; one of {', '.join(BOX_WHISKERS)}")
    k = float(r.get("k", default_k(w)))
    lo, hi = float(r.get("lo", 5.0)), float(r.get("hi", 95.0))
    if not (math.isfinite(k) and k >= 0):
        raise ValueError("whisker coefficient must be a finite number >= 0")
    if not (0 <= lo < hi <= 100):
        raise ValueError("whisker percentiles need 0 <= lo < hi <= 100")
    box_lo = float(
        r.get("box_lo", r.get("boxLo", 25.0))
    )  # both spellings: the wire's and the dict's
    box_hi = float(r.get("box_hi", r.get("boxHi", 75.0)))
    if not (0 <= box_lo < 50 < box_hi <= 100):
        raise ValueError("box edge percentiles need 0 <= low < 50 < high <= 100")
    return {
        "quantile": q,
        "whisker": w,
        "k": k,
        "lo": lo,
        "hi": hi,
        "box_lo": box_lo,
        "box_hi": box_hi,
    }


def _rank(x: NDArray[np.float64], i: int) -> float:
    return float(x[min(max(i, 1), x.size) - 1])


def percentile(v: NDArray[np.float64], p: float, quantile: str = "linear") -> float:
    """The ``p``-th percent point of ``v`` under one quantile rule."""
    x = np.sort(np.asarray(v, dtype=float))
    n = x.size
    if quantile == "linear":
        return float(np.percentile(x, p))
    if quantile == "weibull":
        t = (n + 1) * p / 100
    else:
        t = n * p / 100
    j = math.floor(t + _EPS)
    g = t - j
    exact = abs(g) < _EPS
    if quantile == "avg":
        return (_rank(x, j) + _rank(x, j + 1)) / 2 if exact else _rank(x, j + 1)
    if quantile == "edf":
        return _rank(x, j) if exact else _rank(x, j + 1)
    if quantile == "nearest":
        if abs(g - 0.5) < _EPS:
            return _rank(x, j) if j % 2 == 0 else _rank(x, j + 1)
        return _rank(x, round(t))
    return _rank(x, j) + g * (_rank(x, j + 1) - _rank(x, j))  # weibull, np


def whiskers(
    v: NDArray[np.float64], q1: float, q3: float, mean: float, sd: float, rule: dict[str, Any]
) -> tuple[float, float]:
    """The two whisker ends of ``v`` under a checked ``rule`` (``sd`` is NaN below two values)."""
    kind, k = rule["whisker"], rule["k"]
    if kind == "none":
        return q1, q3
    if kind == "range":
        return float(v.min()), float(v.max())
    if kind == "pct":
        quantile = rule["quantile"]
        return percentile(v, rule["lo"], quantile), percentile(v, rule["hi"], quantile)
    if kind in ("sd", "se"):
        half = k * (sd if kind == "sd" else sd / math.sqrt(v.size)) if v.size >= 2 else 0.0
        return mean - half, mean + half
    iqr = q3 - q1
    below, above = v[v >= q1 - k * iqr], v[v <= q3 + k * iqr]
    # Never inside the box (matplotlib's clamp; ``boxRule.ts`` does the same).
    return (
        min(float(below.min()), q1) if below.size else q1,
        max(float(above.max()), q3) if above.size else q3,
    )
