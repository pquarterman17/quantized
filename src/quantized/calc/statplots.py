"""Statistical-plot primitives: box/whisker, violin KDE, Q-Q, histogram.

ORIGIN_GAP_PLAN #16 (calc math). Pure numpy/scipy — the same numbers drive
the interactive (uPlot / Canvas) stage and the matplotlib publication export,
so the two are guaranteed identical.

Design choices pinned to standard references so the tests can use exact
oracles:

- ``box_stats`` reproduces ``matplotlib.cbook.boxplot_stats`` (linear-
  interpolation quartiles + Tukey 1.5*IQR whisker rule + fliers), so an
  interactive box and an exported box show the same whiskers and outliers.
- ``histogram`` delegates bin selection to ``numpy.histogram``'s documented
  rules (``fd`` / ``sturges`` / ``scott`` / ``rice`` / ``sqrt`` / ``auto``).
- ``qq_plot`` uses Blom plotting positions; its fitted reference line is
  cross-checked against ``scipy.stats.probplot``.
- ``violin_kde`` wraps ``scipy.stats.gaussian_kde`` (Scott / Silverman).
"""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

from quantized.calc.bin_rule_limit import MAX_BINS as _MAX_BINS
from quantized.calc.bin_rule_limit import limit_bins
from quantized.calc.box_rule import check_rule, percentile, whiskers
from quantized.calc.statplots_fitdist import POSITIVE_FAMILIES, fit_distribution, fit_note
from quantized.calc.statplots_log import (
    log_edges,
    positive,
    qq_to_values,
    rule_cut_note,
    rule_edges,
)
from quantized.calc.statplots_qq import (
    band_edges,
    check_qq_options,
    line_r_squared,
    reference_line,
)

__all__ = [
    "ERROR_BAR_KINDS",
    "box_stats",
    "deterministic_jitter",
    "error_bar_bounds",
    "grouped_box_stats",
    "histogram",
    "histogram_multi",
    "qq_plot",
    "violin_kde",
]

# ── Deterministic point jitter (JMP_GAP J5 #1) ──────────────────────────────
# A pure hash of (row_index, category) -> [-1, 1], NEVER np.random -- so a raw
# point's horizontal scatter within its box/strip category slot is stable
# across re-renders (test stability) and IDENTICAL between the interactive
# canvas and the matplotlib export. `frontend/src/lib/jitter.ts`'s
# `deterministicJitter` mirrors this bit-for-bit: FNV-1a hashes the UTF-8
# category bytes, XORs in a Knuth-multiplicative row term, then a `triple32`
# integer mix (a well-known 32-bit avalanche hash) -- verified byte-identical
# against the JS implementation for the shared fixtures both test suites pin.
_FNV_OFFSET_BASIS = 0x811C9DC5
_FNV_PRIME = 0x01000193
_MASK32 = 0xFFFFFFFF


def _fnv1a32(data: bytes) -> int:
    h = _FNV_OFFSET_BASIS
    for byte in data:
        h ^= byte
        h = (h * _FNV_PRIME) & _MASK32
    return h


def _triple32(x: int) -> int:
    x &= _MASK32
    x ^= x >> 16
    x = (x * 0x7FEB352D) & _MASK32
    x ^= x >> 15
    x = (x * 0x846CA68B) & _MASK32
    x ^= x >> 16
    return x


def deterministic_jitter(row_index: int, category: str) -> float:
    """Deterministic pseudo-random offset in ``[-1, 1]`` for one
    ``(row_index, category)`` pair -- the box/strip "show points" jitter.
    Row-state exclusion (#50) simply omits a row's point; it never
    renumbers or reseeds its still-visible neighbours, because the hash
    depends only on the ORIGINAL dataset row index, not a point's position
    within the filtered group.
    """
    cat_hash = _fnv1a32(category.encode("utf-8"))
    row_term = (int(row_index) * 0x9E3779B1) & _MASK32
    mixed = _triple32((cat_hash ^ row_term) & _MASK32)
    return (mixed / 4294967295.0) * 2.0 - 1.0


def _finite(x: NDArray[np.float64] | list[float]) -> NDArray[np.float64]:
    v = np.asarray(x, dtype=float).ravel()
    return np.asarray(v[np.isfinite(v)], dtype=float)


def box_stats(
    data: NDArray[np.float64] | list[float],
    *,
    whis: float | str = 1.5,
    rule: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Box-and-whisker statistics matching ``matplotlib.cbook.boxplot_stats``.

    ``rule`` (``calc.box_rule``) picks another quantile and whisker rule; without it the numbers
    are exactly the default described here. A ``rule`` wins over ``whis``.

    Quartiles use linear interpolation (numpy default / matplotlib boxplot).
    ``whis`` is either the IQR multiplier for Tukey whiskers (default 1.5 —
    whiskers reach the most extreme datum within ``Q1 - whis*IQR`` ..
    ``Q3 + whis*IQR``, points beyond are fliers/outliers) or the string
    ``"range"`` for min/max whiskers (no outliers).
    """
    v = _finite(data)
    if v.size == 0:
        raise ValueError("box_stats needs at least one finite value")
    if rule is not None:
        r = check_rule(rule)
        q1, med, q3 = (
            percentile(v, p, r["quantile"]) for p in (r["box_lo"], 50, r["box_hi"])
        )
    else:
        r = None
        q1, med, q3 = (float(x) for x in np.percentile(v, [25, 50, 75]))
    iqr = q3 - q1
    if r is not None:
        sd0 = float(v.std(ddof=1)) if v.size >= 2 else float("nan")
        whislo, whishi = whiskers(v, q1, q3, float(v.mean()), sd0, r)
    elif whis == "range":
        whislo, whishi = float(v.min()), float(v.max())
    else:
        k = float(whis)
        lo_fence, hi_fence = q1 - k * iqr, q3 + k * iqr
        below, above = v[v >= lo_fence], v[v <= hi_fence]
        # A whisker never ends inside the box (matplotlib's clamp): an interpolated
        # quartile can lie beyond the most extreme datum within the fence.
        whislo = min(float(below.min()), q1) if below.size else q1
        whishi = max(float(above.max()), q3) if above.size else q3
    fliers = v[(v < whislo) | (v > whishi)]
    if r is not None and r["whisker"] in ("range", "none"):
        fliers = v[:0]
    mean = float(v.mean())
    n = int(v.size)
    # Mean +/- 95% CI (JMP_GAP J5 #2): a t-based CI, mean +/- t(0.975, n-1)*sem
    # -- delegates to scipy.stats.t (a standard published algorithm, CLAUDE.md's
    # "delegate" rule), unlike the idiosyncratic box/whisker math above which
    # mirrors matplotlib's own local convention. n<2 has no defined spread
    # (ddof=1 sample std needs >=2 points); the CI degenerates to the mean
    # itself and sem is NaN, mirroring `boxStatsClient`'s same-n edge case.
    # ``sd`` (P2.6 box 1, the SD error bar) is the same ddof=1 sample SD the
    # sem is built from, NaN below n=2 exactly like ``sem``.
    if n >= 2:
        sd = float(v.std(ddof=1))
        sem = float(sd / np.sqrt(n))
        t_crit = float(sps.t.ppf(0.975, n - 1))
        ci_lo, ci_hi = mean - t_crit * sem, mean + t_crit * sem
    else:
        sd = sem = float("nan")
        ci_lo = ci_hi = mean
    return {
        "q1": q1, "median": med, "q3": q3, "iqr": iqr,
        "whislo": whislo, "whishi": whishi,
        "mean": mean,
        "sd": sd,
        "sem": sem,
        "ci_lo": ci_lo,
        "ci_hi": ci_hi,
        "n": n,
        "fliers": [float(x) for x in np.sort(fliers)],
        "whis": whis,
        **({"rule": r} if r is not None else {}),
    }


# Error-bar kinds for the categorical plots' mean marker (P2.6 box 1). All
# three are about the MEAN, with the conventions pinned once here and mirrored
# by ``frontend/src/lib/statMarks.ts`` (``errorBounds``), which the shared
# fixture ``tests/fixtures/wire/stat_error_bars.json`` holds both to:
#   sd   -- mean +/- s, s the SAMPLE standard deviation (n-1 denominator);
#   se   -- mean +/- s/sqrt(n);
#   ci95 -- mean +/- t(0.975, n-1) * s/sqrt(n), the two-sided 95% Student-t
#           interval (``box_stats``'s own ci_lo/ci_hi).
# Undefined below n=2 (no spread): no error bar is drawn.
ERROR_BAR_KINDS = ("sd", "se", "ci95")


def error_bar_bounds(
    stats: dict[str, Any], kind: str, level: float | None = None,
) -> tuple[float, float] | None:
    """``(lo, hi)`` of ``kind``'s error bar around ``stats["mean"]`` (one
    ``box_stats`` result), or ``None`` when there is none to draw: ``kind`` is
    ``"none"``, or n < 2 so the spread is undefined. ``level`` (percent, 50 to
    100 exclusive) sets the confidence of ``ci95``: mean +/- t((1+level/100)/2,
    n-1) * sem; ``None`` or 95 is the interval ``box_stats`` carries."""
    if kind == "none":
        return None
    if kind not in ERROR_BAR_KINDS:
        raise ValueError(f"error bars must be one of {('none', *ERROR_BAR_KINDS)}")
    if int(stats["n"]) < 2:
        return None
    mean = float(stats["mean"])
    if kind == "ci95":
        if level is not None and level != 95:
            t_crit = float(sps.t.ppf((1 + level / 100) / 2, int(stats["n"]) - 1))
            half = t_crit * float(stats["sem"])
            return mean - half, mean + half
        return float(stats["ci_lo"]), float(stats["ci_hi"])
    half = float(stats["sd"] if kind == "sd" else stats["sem"])
    return mean - half, mean + half


def grouped_box_stats(
    groups: list[NDArray[np.float64]] | list[list[float]],
    *,
    labels: list[str] | None = None,
    whis: float | str = 1.5,
    rule: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """``box_stats`` for each group; the payload a grouped box plot consumes."""
    if labels is not None and len(labels) != len(groups):
        raise ValueError("labels length must match the number of groups")
    boxes = []
    for i, g in enumerate(groups):
        stats = box_stats(np.asarray(g, dtype=float), whis=whis, rule=rule)
        stats["label"] = labels[i] if labels else f"group {i + 1}"
        boxes.append(stats)
    return {"boxes": boxes, "n_groups": len(boxes)}


def violin_kde(
    data: NDArray[np.float64] | list[float],
    *,
    bw_method: str | float = "scott",
    n_points: int = 128,
    cut: float = 2.0,
    log: bool = False,
) -> dict[str, Any]:
    """Gaussian-KDE density for a violin plot.

    ``log``: a log value axis (``calc.statplots_log``): the values at or below zero are left out,
    the density is estimated on ln(value) and ``x`` is the grid back at the values.

    Evaluates ``scipy.stats.gaussian_kde`` on a grid spanning the data
    extended by ``cut`` bandwidths on each side (seaborn's convention). The
    returned ``density`` integrates to ~1 over the grid; the caller mirrors
    it about the category axis to draw the violin.
    """
    v = positive(data) if log else _finite(data)
    if v.size < 2:
        raise ValueError("violin_kde needs at least 2 finite values")
    if float(np.ptp(v)) == 0.0:
        raise ValueError("violin_kde needs non-constant data")
    w = np.log(v) if log else v  # the estimate's own coordinate
    kde = sps.gaussian_kde(w, bw_method=bw_method)
    bw = float(np.sqrt(kde.covariance[0, 0]))  # effective bandwidth (std units)
    lo, hi = float(w.min()) - cut * bw, float(w.max()) + cut * bw
    grid = np.linspace(lo, hi, int(n_points))
    density = np.asarray(kde(grid), dtype=float)
    if log:
        grid = np.exp(grid)
    return {
        "x": [float(x) for x in grid],
        "density": [float(d) for d in density],
        "bandwidth": bw,
        "quartiles": [float(x) for x in np.percentile(v, [25, 50, 75])],
        "n": int(v.size),
    }


def _blom_positions(n: int) -> NDArray[np.float64]:
    """Blom plotting positions (i - 3/8)/(n + 1/4): the normal-QQ standard."""
    i = np.arange(1, n + 1, dtype=float)
    return np.asarray((i - 0.375) / (n + 0.25), dtype=float)


def qq_plot(
    data: NDArray[np.float64] | list[float],
    *,
    dist: str = "norm",
    line: str = "ls",
    band: str | None = None,
    level: float = 0.95,
    log: bool = False,
) -> dict[str, Any]:
    """Quantile-quantile / probability-plot coordinates against ``dist``.

    ``log`` (a log value axis, ``calc.statplots_log``): the log-normal plot. Values at or below
    zero are left out, everything is fitted to ln(value) and the sample quantiles, the line
    (``ln y = slope * t + intercept``) and the band are read at the values; the result says ``log``.

    Sorts the sample (``sample_quantiles``) and pairs it with the theoretical
    quantiles (``theoretical_quantiles``) of ``dist`` at Blom plotting
    positions. Fits a reference line by least squares; for a perfect fit the
    points fall on it. ``dist`` is any location-scale ``scipy.stats``
    continuous distribution name (``norm``, ``logistic``, ``laplace``, ...).

    Opt-in (``calc.statplots_qq``): ``line`` picks the reference line (``ls`` as
    above, ``quartile`` or ``moment``) and ``band`` adds a pointwise confidence
    band at ``level`` (``order`` statistics, or Origin's normal-theory ``wald``);
    the response then carries ``line`` and ``band`` (absent by default). ``r_squared`` is
    always that of the line the response carries (``slope`` / ``intercept``); a sample with no
    spread has none: ``r_squared`` is ``None`` and ``r_squared_reason`` says "no spread".
    """
    check_qq_options(dist, line, band, level)
    if log:
        v0 = positive(data)
        if v0.size < 3:
            raise ValueError("qq_plot needs at least 3 finite values above zero on a log axis")
        return qq_to_values(qq_plot(np.log(v0), dist=dist, line=line, band=band, level=level))
    v = _finite(data)
    if v.size < 3:
        raise ValueError("qq_plot needs at least 3 finite values")
    rv = getattr(sps, dist, None)
    if not isinstance(rv, sps.rv_continuous):
        # A name like 'kstest' resolves to a plain function, not a distribution;
        # it would otherwise blow up on rv.ppf(...) with AttributeError -> 500.
        raise ValueError(f"unknown distribution '{dist}'")
    if band is not None and float(np.ptp(v)) == 0.0:
        raise ValueError(f"the sample has no spread (every value is {float(v[0]):g})")
    ordered = np.sort(v)
    theo = np.asarray(rv.ppf(_blom_positions(v.size)), dtype=float)
    slope, intercept, r, _, _ = sps.linregress(theo, ordered)
    out: dict[str, Any] = {
        "theoretical_quantiles": [float(x) for x in theo],
        "sample_quantiles": [float(x) for x in ordered],
        "slope": float(slope),
        "intercept": float(intercept),
        "r_squared": float(r) ** 2,
        "dist": dist,
        "n": int(v.size),
    }
    if line != "ls":
        out["slope"], out["intercept"] = reference_line(theo, ordered, rv, line)
        out["line"] = line
        out["r_squared"] = line_r_squared(theo, ordered, out["slope"], out["intercept"])
    if float(np.ptp(v)) == 0.0:
        # One honest refusal for every line: a sample with no spread has no R^2 (the band's
        # refusal above says the same). The screen and the export both read this result.
        out["r_squared"] = None
        out["r_squared_reason"] = "no spread"
    if band is not None:
        lower, upper, axis = band_edges(
            theo, ordered, rv, out["slope"], out["intercept"], band, level
        )
        out["band"] = {
            "method": band, "level": float(level), "lower": lower, "upper": upper, "axis": axis,
        }
    return out


def histogram(
    data: NDArray[np.float64] | list[float],
    *,
    bins: str | int = "fd",
    density: bool = False,
    fit: str | None = None,
    log: bool = False,
) -> dict[str, Any]:
    """Histogram with a data-driven bin rule and an optional fit overlay.

    ``log`` (a log X axis, ``calc.statplots_log``): values at or below zero are left out and the
    rule runs on ln(value), so the bins are log-spaced; a density is per unit of the value.

    ``bins`` is a numpy bin rule (``"fd"``, ``"sturges"``, ``"scott"``,
    ``"rice"``, ``"sqrt"``, ``"auto"``) or an explicit integer count.
    ``fit="norm"`` (or another location-scale ``scipy.stats`` name) adds a
    fitted PDF sampled on a fine grid over the data range, for the
    distribution-fit overlay.
    """
    v = positive(data) if log else _finite(data)
    if v.size < 1:
        raise ValueError("histogram needs at least 1 finite value")
    if v.size == 1 and fit is not None:
        raise ValueError("a distribution fit needs at least 2 finite values")
    if isinstance(bins, int) and bins > _MAX_BINS:
        raise ValueError(f"bins {bins} is too large; at most {_MAX_BINS}")
    # One point: numpy's rule would give a zero-width range; draw the single
    # unit-wide bin centred on it (Origin's one-bin histogram), whatever `bins`.
    one = [float(v[0]) - 0.5, float(v[0]) + 0.5] if v.size == 1 else None
    if log:
        counts, edges = np.histogram(v, bins=log_edges(v, bins), density=density)
    else:
        counts, edges = np.histogram(v, bins=one or limit_bins(v, bins), density=density)
    centers = 0.5 * (edges[:-1] + edges[1:])
    out: dict[str, Any] = {
        "counts": [float(c) for c in counts],
        "edges": [float(e) for e in edges],
        "centers": [float(c) for c in centers],
        "n_bins": int(counts.size),
        "n": int(v.size),
        "density": density,
        "bins": bins,
    }
    if cut := rule_cut_note(v, bins, log):
        out["note"] = cut
    if fit is not None:
        rv, params = fit_distribution(v, fit)
        lo, hi = float(v.min()), float(v.max())
        grid = np.geomspace(lo, hi, 256) if log and hi > lo else np.linspace(lo, hi, 256)
        pdf = np.asarray(rv.pdf(grid, *params), dtype=float)
        out["fit"] = {
            "dist": fit,
            "params": [float(p) for p in params],
            "x": [float(x) for x in grid],
            "pdf": [float(p) for p in pdf],
        }
        if fit in POSITIVE_FAMILIES:  # the new families name their parameters under the plot
            out["fit"]["note"] = fit_note(fit, params)
    return out


def histogram_multi(
    columns: Sequence[NDArray[np.float64] | list[float]],
    *,
    bins: str | int = "fd",
    log: bool = False,
) -> dict[str, Any]:
    """Several columns binned on ONE shared set of edges (Origin's multi-column
    histogram): the bin rule runs on the pooled finite values, so every
    column's counts line up bin for bin. ``series[i]`` is column ``i``'s
    ``{"counts", "n"}``; a column with no finite value counts zeros."""
    if not columns:
        raise ValueError("histogram needs at least one column")
    if isinstance(bins, int) and bins > _MAX_BINS:
        raise ValueError(f"bins {bins} is too large; at most {_MAX_BINS}")
    finite = [positive(c) if log else _finite(c) for c in columns]
    pooled = np.concatenate(finite)
    if pooled.size < 1:
        raise ValueError("histogram needs at least 1 finite value")
    one = [float(pooled[0]) - 0.5, float(pooled[0]) + 0.5] if np.unique(pooled).size == 1 else None
    edges = rule_edges(pooled, bins, one, log)
    series = [
        {"counts": [float(c) for c in np.histogram(v, bins=edges)[0]], "n": int(v.size)}
        for v in finite
    ]
    out = {
        "edges": [float(e) for e in edges],
        "series": series,
        "n_bins": int(edges.size - 1),
        "n": int(pooled.size),
        "bins": bins,
    }
    if cut := rule_cut_note(pooled, bins, log):
        out["note"] = cut
    return out
