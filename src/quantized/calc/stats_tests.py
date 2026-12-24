"""Nonparametric hypothesis tests + normality/variance assumption checks.

Thin, typed wrappers around ``scipy.stats`` (BSD) returning uniform result
dicts, in the style of ``calc.stats``. New capability beyond MATLAB parity
(ORIGIN_GAP_PLAN #25 + the wrapper half of #26); validated against
hand-derivable exact small-sample values in ``tests/test_calc_stats_tests.py``.

All functions are pure: ndarrays in, plain dicts out. No FastAPI imports.
"""

from __future__ import annotations

import warnings
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats as sps

from quantized.calc._constant import is_constant

_ALTERNATIVES = ("two-sided", "less", "greater")


def _check_alternative(alternative: str) -> str:
    if alternative not in _ALTERNATIVES:
        raise ValueError(f"alternative must be one of {_ALTERNATIVES}, got {alternative!r}")
    return alternative


def _clean(x: NDArray[np.float64]) -> NDArray[np.float64]:
    x = np.asarray(x, dtype=float).ravel()
    return x[np.isfinite(x)]


def _differences(
    x: NDArray[np.float64], y: NDArray[np.float64] | None, mu: float, test: str
) -> NDArray[np.float64]:
    """Finite ``x - y`` (or ``x - mu``). Pairs are formed BEFORE dropping
    missing values, so a gap in one column never shifts the other's rows."""
    a = np.asarray(x, dtype=float).ravel()
    if y is not None:
        b = np.asarray(y, dtype=float).ravel()
        if b.size != a.size:
            raise ValueError(f"{test}: x and y must be the same length")
        d = a - b
    else:
        d = a - mu
    return np.asarray(d[np.isfinite(d)], dtype=float)


def mann_whitney(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    alternative: str = "two-sided",
) -> dict[str, Any]:
    """Mann-Whitney U test (independent two-sample rank test).

    Exact p-value for small samples without ties, normal approximation
    otherwise (scipy ``method='auto'``). Reference: Conover, *Practical
    Nonparametric Statistics*, 3rd ed., ch. 5.
    """
    x, y = _clean(x), _clean(y)
    _check_alternative(alternative)
    if x.size < 1 or y.size < 1:
        raise ValueError("mann_whitney needs at least one observation per group")
    res = sps.mannwhitneyu(x, y, alternative=alternative, method="auto")
    return {
        "U": float(res.statistic),
        "p": float(res.pvalue),
        "n1": int(x.size),
        "n2": int(y.size),
        "alternative": alternative,
        "method": "Mann-Whitney U",
    }


def wilcoxon_signed_rank(
    x: NDArray[np.float64],
    y: NDArray[np.float64] | None = None,
    mu: float = 0.0,
    alternative: str = "two-sided",
) -> dict[str, Any]:
    """Wilcoxon signed-rank test (paired two-sample, or one-sample vs ``mu``).

    Zero differences are dropped (Wilcoxon's original treatment). Exact
    p-value for small samples without ties. Reference: Conover ch. 5.7.
    """
    _check_alternative(alternative)
    d = _differences(x, y, mu, "wilcoxon_signed_rank")
    if not np.any(d != 0.0):
        raise ValueError("wilcoxon_signed_rank: all differences are zero")
    res = sps.wilcoxon(d, alternative=alternative, zero_method="wilcox", method="auto")
    return {
        "W": float(res.statistic),
        "p": float(res.pvalue),
        "n": int(np.count_nonzero(d)),
        "alternative": alternative,
        "method": "Wilcoxon signed-rank",
    }


def kruskal_wallis(groups: list[NDArray[np.float64]]) -> dict[str, Any]:
    """Kruskal-Wallis H test (one-way ANOVA on ranks, k independent groups).

    H is chi-squared distributed with k-1 degrees of freedom under H0.
    Reference: Kruskal & Wallis, JASA 47 (1952) 583.
    """
    cleaned = [_clean(g) for g in groups]
    if len(cleaned) < 2:
        raise ValueError("kruskal_wallis needs at least 2 groups")
    if any(g.size < 1 for g in cleaned):
        raise ValueError("kruskal_wallis: every group needs at least one observation")
    if is_constant(np.concatenate(cleaned)):
        raise ValueError("kruskal_wallis: all observations are identical; ranks are undefined")
    res = sps.kruskal(*cleaned)
    return {
        "H": float(res.statistic),
        "p": float(res.pvalue),
        "df": len(cleaned) - 1,
        "n_groups": len(cleaned),
        "N": int(sum(g.size for g in cleaned)),
        "method": "Kruskal-Wallis H",
    }


def friedman(groups: list[NDArray[np.float64]]) -> dict[str, Any]:
    """Friedman test (repeated measures on ranks; k treatments x n blocks).

    Each entry of ``groups`` is one treatment measured over the same n
    blocks (equal lengths required). A block with a non-finite value in any
    treatment is dropped (``n_blocks`` counts those used), as the sibling tests
    drop non-finite values. Reference: Friedman, JASA 32 (1937) 675.
    """
    arrs = [np.asarray(g, dtype=float).ravel() for g in groups]
    if len(arrs) < 3:
        raise ValueError("friedman needs at least 3 treatments (scipy restriction)")
    n = arrs[0].size
    if n < 2 or any(a.size != n for a in arrs):
        raise ValueError("friedman: all treatments need the same number (>=2) of blocks")
    complete = np.all(np.isfinite(np.vstack(arrs)), axis=0)
    arrs = [a[complete] for a in arrs]
    n = arrs[0].size
    if n < 2:
        raise ValueError("friedman: fewer than 2 blocks have a finite value in every treatment")
    if all(is_constant(block) for block in np.column_stack(arrs)):
        raise ValueError("friedman: every block is completely tied; ranks are undefined")
    res = sps.friedmanchisquare(*arrs)
    return {
        "chi2": float(res.statistic),
        "p": float(res.pvalue),
        "df": len(arrs) - 1,
        "n_treatments": len(arrs),
        "n_blocks": n,
        "method": "Friedman chi-square",
    }


def sign_test(
    x: NDArray[np.float64],
    y: NDArray[np.float64] | None = None,
    mu: float = 0.0,
    alternative: str = "two-sided",
) -> dict[str, Any]:
    """Sign test (paired or one-sample vs ``mu``) via exact binomial test.

    Ignores zero differences; p from Binomial(n_pos + n_neg, 1/2).
    ``alternative='greater'`` tests median > mu (i.e. an excess of positive
    differences). Reference: Conover ch. 3.4.
    """
    _check_alternative(alternative)
    d = _differences(x, y, mu, "sign_test")
    d = d[d != 0.0]
    if d.size == 0:
        raise ValueError("sign_test: no nonzero differences")
    n_pos = int(np.count_nonzero(d > 0))
    n = int(d.size)
    res = sps.binomtest(n_pos, n, 0.5, alternative=alternative)
    return {
        "n_pos": n_pos,
        "n_neg": n - n_pos,
        "n": n,
        "p": float(res.pvalue),
        "alternative": alternative,
        "method": "sign test (exact binomial)",
    }


def shapiro_wilk(x: NDArray[np.float64]) -> dict[str, Any]:
    """Shapiro-Wilk normality test. Valid for 3 <= n <= 5000.

    Reference: Shapiro & Wilk, Biometrika 52 (1965) 591.
    """
    x = _clean(x)
    if x.size < 3:
        raise ValueError("shapiro_wilk needs at least 3 observations")
    if x.size > 5000:
        raise ValueError("shapiro_wilk p-value unreliable above n=5000; subsample first")
    if is_constant(x):
        raise ValueError("shapiro_wilk: all values are identical; normality is undefined")
    res = sps.shapiro(x)
    return {
        "W": float(res.statistic),
        "p": float(res.pvalue),
        "N": int(x.size),
        "method": "Shapiro-Wilk",
    }


def anderson_darling(x: NDArray[np.float64]) -> dict[str, Any]:
    """Anderson-Darling normality test (parameters estimated from the data).

    Returns the A^2 statistic with critical values at fixed significance
    levels instead of a p-value (Stephens' tabulation, as in scipy).
    Reference: Stephens, JASA 69 (1974) 730.
    """
    x = _clean(x)
    if x.size < 3:
        raise ValueError("anderson_darling needs at least 3 observations")
    if is_constant(x):
        raise ValueError("anderson_darling: all values are identical; normality is undefined")
    # keep the classic critical-value-table behavior (scipy >= 1.17 warns
    # pending a p-value API migration; revisit when we require that API)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", FutureWarning)
        res = sps.anderson(x, dist="norm")
    crit = np.asarray(res.critical_values, dtype=float)
    sig = np.asarray(res.significance_level, dtype=float)
    a2 = float(res.statistic)
    return {
        "A2": a2,
        "critical_values": crit.tolist(),
        "significance_levels_pct": sig.tolist(),
        "reject_at_5pct": bool(a2 > crit[sig == 5.0][0]) if np.any(sig == 5.0) else None,
        "N": int(x.size),
        "method": "Anderson-Darling (normal)",
    }


def levene(groups: list[NDArray[np.float64]], center: str = "median") -> dict[str, Any]:
    """Levene test for equal variances across k groups.

    ``center='median'`` is the robust Brown-Forsythe variant (default);
    ``'mean'`` is the classic Levene test. Reference: Brown & Forsythe,
    JASA 69 (1974) 364.
    """
    if center not in ("median", "mean", "trimmed"):
        raise ValueError("center must be 'median', 'mean', or 'trimmed'")
    cleaned = [_clean(g) for g in groups]
    if len(cleaned) < 2 or any(g.size < 2 for g in cleaned):
        raise ValueError("levene needs >=2 groups with >=2 observations each")
    if all(is_constant(g) for g in cleaned):
        raise ValueError("levene: every group is constant; there is no spread to compare")
    res = sps.levene(*cleaned, center=center)
    if not np.isfinite(res.statistic):
        raise ValueError("levene is undefined: the deviations do not vary within the groups")
    return {
        "W": float(res.statistic),
        "p": float(res.pvalue),
        "center": center,
        "n_groups": len(cleaned),
        "method": "Brown-Forsythe" if center == "median" else "Levene",
    }


def ks_normal(
    x: NDArray[np.float64],
    loc: float | None = None,
    scale: float | None = None,
) -> dict[str, Any]:
    """One-sample Kolmogorov-Smirnov test against a normal distribution.

    When ``loc``/``scale`` are omitted they are estimated from the sample
    (mean, ddof=1 std); the p-value is then only approximate (Lilliefors
    situation) and flagged via ``params_estimated``. Prefer Shapiro-Wilk
    for pure normality checks; use this when loc/scale are known a priori.
    """
    x = _clean(x)
    if x.size < 3:
        raise ValueError("ks_normal needs at least 3 observations")
    estimated = loc is None or scale is None
    loc_v = float(np.mean(x)) if loc is None else float(loc)
    scale_v = float(np.std(x, ddof=1)) if scale is None else float(scale)
    if scale_v <= 0 or (scale is None and is_constant(x)):
        raise ValueError("ks_normal: scale must be positive")
    # frozen-cdf form: the string form ("norm" + args) trips a broken
    # ndtr fast path in some scipy releases
    res = sps.kstest(x, sps.norm(loc=loc_v, scale=scale_v).cdf)
    return {
        "D": float(res.statistic),
        "p": float(res.pvalue),
        "loc": loc_v,
        "scale": scale_v,
        "params_estimated": estimated,
        "N": int(x.size),
        "method": "Kolmogorov-Smirnov (normal)",
    }


def ks_two_sample(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    alternative: str = "two-sided",
) -> dict[str, Any]:
    """Two-sample Kolmogorov-Smirnov test (same-distribution null)."""
    x, y = _clean(x), _clean(y)
    _check_alternative(alternative)
    if x.size < 1 or y.size < 1:
        raise ValueError("ks_two_sample needs at least one observation per sample")
    res = sps.ks_2samp(x, y, alternative=alternative)
    return {
        "D": float(res.statistic),
        "p": float(res.pvalue),
        "n1": int(x.size),
        "n2": int(y.size),
        "alternative": alternative,
        "method": "Kolmogorov-Smirnov (two-sample)",
    }


def recommend_test(
    groups: list[NDArray[np.float64]],
    *,
    paired: bool = False,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """The "which test?" decision tree (ORIGIN_GAP_PLAN #26 chooser logic).

    Checks per-group normality (Shapiro-Wilk) and, for >= 2 groups, equal
    variances (Brown-Forsythe), then recommends the parametric test when the
    assumptions hold and the nonparametric analogue otherwise. Returns the
    recommendation (name + /api/stats endpoint), the checks it ran, and
    plain-language reasons — so a UI can show its work.
    """
    if not groups:
        raise ValueError("recommend_test needs at least one group")
    if paired:
        if len(groups) != 2:
            raise ValueError("paired analysis needs exactly 2 groups")
        a, b = (np.asarray(g, dtype=float).ravel() for g in groups)
        if a.size != b.size:
            raise ValueError("paired groups must have the same length")
        keep = np.isfinite(a) & np.isfinite(b)  # whole pairs, never per column
        cleaned = [a[keep], b[keep]]
    else:
        cleaned = [_clean(g) for g in groups]
    if any(g.size < 3 for g in cleaned):
        raise ValueError("every group needs at least 3 observations")

    reasons: list[str] = []
    checks: dict[str, Any] = {"alpha": alpha}

    # Normality: for a paired design the DIFFERENCES are what must be normal.
    if paired:
        targets = [cleaned[0] - cleaned[1]]
        labels = ["differences"]
    else:
        targets = cleaned
        labels = [f"group {i}" for i in range(len(cleaned))]
    norm_ps: list[float] = []
    constant: list[str] = []
    for lab, t in zip(labels, targets, strict=True):
        p = float("nan")
        if is_constant(t):
            constant.append(lab)
            reasons.append(f"{lab}: all values identical, not treated as normal")
        elif t.size > 5000:
            reasons.append(f"{lab}: n>5000, Shapiro skipped (assumed normal by CLT)")
        else:
            p = shapiro_wilk(t)["p"]
        norm_ps.append(p)
    checks["shapiro_p"] = norm_ps
    bad = [labels[i] for i, p in enumerate(norm_ps) if not np.isnan(p) and p < alpha]
    all_normal = not bad and not constant
    if bad:
        reasons.append(f"non-normal at alpha={alpha}: {', '.join(bad)}")
    elif all_normal:
        reasons.append("normality not rejected for any group (Shapiro-Wilk)")

    equal_var = True
    if not paired and len(cleaned) >= 2:
        try:
            lev = levene(cleaned)
        except ValueError as exc:
            # The chooser still answers; an unchecked assumption is not assumed to hold.
            equal_var = False
            checks["levene_p"] = None
            reasons.append(f"equal variances not checked, so not assumed ({exc})")
        else:
            checks["levene_p"] = lev["p"]
            equal_var = lev["p"] >= alpha
            reasons.append(
                f"equal variances {'not rejected' if equal_var else 'REJECTED'} "
                f"(Brown-Forsythe p={lev['p']:.3g})"
            )

    k = len(cleaned)
    if k == 1:
        rec = ("one-sample t-test", "/api/stats/ttest") if all_normal else (
            "Wilcoxon signed-rank (one-sample)", "/api/stats/wilcoxon")
    elif paired:
        rec = ("paired t-test", "/api/stats/ttest") if all_normal else (
            "Wilcoxon signed-rank (paired)", "/api/stats/wilcoxon")
    elif k == 2:
        rec = ("Welch two-sample t-test", "/api/stats/ttest") if all_normal else (
            "Mann-Whitney U", "/api/stats/mann-whitney")
    else:
        rec = ("one-way ANOVA (+ Tukey HSD post-hoc)", "/api/stats/anova") if (
            all_normal and equal_var) else ("Kruskal-Wallis H", "/api/stats/kruskal")

    return {
        "recommendation": rec[0],
        "endpoint": rec[1],
        "parametric": all_normal and (equal_var or paired or k == 1 or k == 2),
        "n_groups": k,
        "paired": paired,
        "checks": checks,
        "reasons": reasons,
    }
