"""Pure statistics utilities (no Statistics Toolbox). Ports of MATLAB +utilities.

All use MATLAB conventions: sample std/var (ddof=1), bias-corrected sample
skewness/kurtosis (excess), quartiles by linear interpolation on 1..n.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy.special import beta as _beta
from scipy.special import betainc

from quantized.calc._constant import exact_mean, is_constant
from quantized.calc._polyfit_stable import RANK_DEFICIENT, fit_polynomial
from quantized.calc.fit_metrics import negligible_ss
from quantized.calc.moments import excess_kurtosis_g2
from quantized.calc.stats_effect_sizes import anova_effect_sizes

__all__ = [
    "anova1",
    "descriptive_stats",
    "lin_regress",
    "pca_analysis",
    "t_test",
]

_EPS = float(np.finfo(float).eps)
_TINY = float(np.finfo(float).tiny)  # guards a division by a true zero, nothing else


def _t_cdf(t: NDArray[np.float64], nu: float) -> NDArray[np.float64]:
    """Student-t CDF via regularized incomplete beta (matches MATLAB tcdf_local)."""
    tv = np.asarray(t, dtype=float)
    tail = 0.5 * betainc(nu / 2.0, 0.5, nu / (nu + tv**2))
    return np.asarray(np.where(tv < 0, tail, 1.0 - tail), dtype=float)


def _t_sf(t: NDArray[np.float64], nu: float) -> NDArray[np.float64]:
    """Upper-tail Student-t probability P(T > t), accurate far into the tail.

    ``1 - cdf`` cancels to zero or garbage below ~1e-12; the incomplete beta's
    own tail has no subtraction (same reason scipy has ``sf``).
    """
    tv = np.asarray(t, dtype=float)
    tail = 0.5 * betainc(nu / 2.0, 0.5, nu / (nu + tv**2))
    return np.asarray(np.where(tv < 0, 1.0 - tail, tail), dtype=float)


def _t_p2(t: NDArray[np.float64], nu: float) -> NDArray[np.float64]:
    """Two-sided Student-t p-value ``P(|T| > |t|)`` without ``1 - cdf``."""
    tv = np.asarray(t, dtype=float)
    return np.asarray(betainc(nu / 2.0, 0.5, nu / (nu + tv**2)), dtype=float)


def _f_sf(f: float, d1: float, d2: float) -> float:
    """Upper-tail F probability P(F > f) = I_{d2/(d2+d1 f)}(d2/2, d1/2)."""
    return float(betainc(d2 / 2.0, d1 / 2.0, d2 / (d2 + d1 * f)))


def _f_cdf(f: float, d1: float, d2: float) -> float:
    """F-distribution CDF via regularized incomplete beta (matches fcdf_builtin)."""
    x = d1 * f / (d1 * f + d2)
    return float(betainc(d1 / 2.0, d2 / 2.0, x))


def _norminv_approx(p: float) -> float:
    """Rational approx to the standard-normal quantile (Abramowitz-Stegun 26.2.23)."""
    t = math.sqrt(-2.0 * math.log(min(p, 1.0 - p)))
    c0, c1, c2 = 2.515517, 0.802853, 0.010328
    d1, d2, d3 = 1.432788, 0.189269, 0.001308
    z = t - (c0 + c1 * t + c2 * t**2) / (1.0 + d1 * t + d2 * t**2 + d3 * t**3)
    return -z if p < 0.5 else z


def _t_inv(p: float, nu: float) -> float:
    """Student-t quantile: normal-approx seed + Newton refinement (as tinv_builtin,
    but run to convergence: 10 steps left a heavy tail short, 634.07 for 636.62 at
    p=0.9995, nu=1)."""
    t = _norminv_approx(p)
    for _ in range(200):
        cp = float(_t_cdf(np.asarray(t, dtype=float), nu))
        pdf = (1.0 + t**2 / nu) ** (-(nu + 1.0) / 2.0) / (math.sqrt(nu) * _beta(nu / 2.0, 0.5))
        step = (cp - p) / max(pdf, _EPS)
        t = t - step
        if abs(step) <= 1e-13 * abs(t):
            break
    return t


def descriptive_stats(x: NDArray[np.float64]) -> dict[str, Any]:
    """Descriptive statistics of a 1-D array (NaNs dropped). Port of descriptiveStats."""
    arr = np.asarray(x, dtype=float).ravel()
    arr = arr[~np.isnan(arr)]
    n = int(arr.size)
    nan = float("nan")
    if n == 0:
        keys = ["mean", "median", "std", "sem", "var", "min", "max", "range",
                "q1", "q3", "iqr", "skewness", "kurtosis"]
        return {"N": 0, **{k: nan for k in keys}}

    # Moments are computed on the data divided by its largest finite
    # magnitude, then scaled back. Raw powers of tiny values underflow
    # (``(1e-247)**2`` is 0, so std came back 0 and ``std**3`` raised a
    # float division by zero) and of huge ones overflow (``np.mean`` of
    # values near 1e308 sums to inf). Skewness and kurtosis are scale-free,
    # so they need no scaling back at all. The scale is a POWER OF TWO, so
    # dividing and multiplying by it is exact: ordinary data gets
    # bit-identical results, only the out-of-range intermediates change.
    finite = np.abs(arr[np.isfinite(arr)])
    peak = float(np.max(finite)) if finite.size else 0.0
    # frexp's exponent is 1024 for a peak >= 2**1023 (~8.99e307), and 2**1024
    # overflows ldexp (OverflowError -> a 422 "math range error"); capping at
    # 1023 keeps |z| < 2 there and leaves every smaller peak untouched.
    scale = math.ldexp(1.0, min(math.frexp(peak)[1], 1023)) if peak > 0 else 1.0
    z = arr / scale
    constant = is_constant(z)
    zmean = exact_mean(z)
    zstd = (0.0 if constant else float(np.std(z, ddof=1))) if n > 1 else nan
    mean = zmean * scale
    std = zstd * scale
    s: dict[str, Any] = {
        "N": n,
        "mean": mean,
        "median": float(np.median(z)) * scale,
        "std": std,
        "sem": (std / math.sqrt(max(n, 1))) if not math.isnan(std) else nan,
        # scale**2 may itself under/overflow; the product is then the honest
        # nearest double (0 or inf), never an exception.
        "var": zstd * zstd * scale * scale if constant and n > 1
        else float(np.var(z, ddof=1)) * scale * scale if n > 1 else nan,
        "min": float(np.min(arr)),
        "max": float(np.max(arr)),
    }
    s["range"] = s["max"] - s["min"]

    if n >= 4:
        xs = np.sort(arr)
        idx = np.arange(1, n + 1, dtype=float)
        s["q1"] = float(np.interp(0.25 * (n + 1), idx, xs))
        s["q3"] = float(np.interp(0.75 * (n + 1), idx, xs))
        s["iqr"] = s["q3"] - s["q1"]
    else:
        s["q1"] = s["q3"] = s["iqr"] = nan

    if n >= 3 and not math.isnan(zstd) and zstd > 0:
        m3 = float(np.mean((z - zmean) ** 3))
        s["skewness"] = m3 / zstd**3 * (n**2 / ((n - 1) * (n - 2)))
    else:
        s["skewness"] = nan

    # Bias-corrected excess kurtosis G2 (one shared function with the fit
    # residual diagnostics); scale-free, so the scaled data is passed as is.
    s["kurtosis"] = excess_kurtosis_g2(z) if n >= 4 and zstd > 0 else nan

    return s


def lin_regress(
    x: NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    order: int = 1,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Polynomial least-squares regression with inference. Port of utilities.linRegress.

    Returns coefficients (low→high power), standard errors, t-stats and p-values,
    R^2 / adjusted R^2, the F-statistic and its p-value, RMSE, residuals and the
    fitted curve. To evaluate the polynomial elsewhere use ``coeffsScaled`` in
    ``u = (x - xCenter) / xScale`` (additive to the MATLAB result): ``coeffs``
    are for display and lose accuracy for large or offset x. The MATLAB
    ``confBand``/``predBand`` function handles themselves are not ported here --
    ``polynomial_confidence_band`` below implements the confidence-band half
    as a standalone opt-in helper (JMP_GAP_PLAN J3 residual) for callers that
    want one.

    p-values use the regularized incomplete beta (``scipy.special.betainc``), which
    matches the MATLAB local ``tcdf``/``fcdf`` implementations exactly.
    """
    if order < 1:
        raise ValueError("order must be a positive integer")
    xv = np.asarray(x, dtype=float).ravel()
    yv = np.asarray(y, dtype=float).ravel()
    if xv.size != yv.size:
        raise ValueError(f"x and y must have the same length (got {xv.size} vs {yv.size})")
    n = xv.size
    k = order + 1
    if n < k + 1:
        raise ValueError(f"need at least {k + 1} points for order-{order} regression")

    fit = fit_polynomial(xv, yv, order)  # centred QR, not the normal equations
    coeffs, y_fit = fit.coeffs, fit.y_fit
    residuals = yv - y_fit
    df = n - k

    ss_res = float(np.sum(residuals**2))
    ss_tot = float(np.sum((yv - np.mean(yv)) ** 2))
    ss_reg = ss_tot - ss_res
    # Sums of squares that are only round-off of y (calc.fit_metrics): an absolute
    # floor here read all data in small units as constant.
    round_off = negligible_ss(yv)
    flat = ss_tot <= round_off  # constant y: R^2 and F are undefined
    r2 = float("nan") if flat else 1.0 - ss_res / ss_tot
    # Constant y -> ss_tot = 0; MATLAB yields NaN for adjusted R^2 (0/0) too.
    _adj_denom = ss_tot / (n - 1)
    r2_adj = float("nan") if flat else 1.0 - (ss_res / df) / _adj_denom
    mse = ss_res / df
    rmse = math.sqrt(mse)
    # An exact fit leaves only round-off in mse; floor it there so F stays finite.
    f_stat = float("nan") if flat else (ss_reg / order) / max(mse, round_off / df, _TINY)
    f_pvalue = float("nan") if flat else _f_sf(f_stat, order, df)

    se = np.sqrt(np.maximum(mse * fit.variances(), 0.0))
    if fit.rank_deficient:  # the terms are not separately determined: no errors,
        se = np.full(k, np.nan)  # and no F test, whose dof count the lost terms
        f_stat = f_pvalue = float("nan")
    with np.errstate(over="ignore"):  # se = 0 (exact fit): t is huge or inf, p is 0
        t_stats = coeffs / np.maximum(se, _TINY)
        p_values = _t_p2(t_stats, df)

    return {
        **({"warnings": [RANK_DEFICIENT]} if fit.rank_deficient else {}),
        "coeffs": coeffs,
        "se": se,
        "tStats": t_stats,
        "pValues": p_values,
        "R2": r2,
        "R2adj": r2_adj,
        "fStat": f_stat,
        "fPvalue": f_pvalue,
        "RMSE": rmse,
        "residuals": residuals,
        "yFit": y_fit,
        "N": n,
        "df": df,
        # The same polynomial in u = (x - xCenter) / xScale, low to high power.
        # Evaluate THIS form: the x-basis ``coeffs`` cancel badly for offset x.
        "xCenter": fit.centre,
        "xScale": fit.half,
        "coeffsScaled": fit.coeffs_u,
    }


def t_test(
    x: NDArray[np.float64],
    y: NDArray[np.float64] | None = None,
    *,
    mu: float = 0.0,
    paired: bool = False,
    alpha: float = 0.05,
    tail: str = "both",
) -> dict[str, Any]:
    """Student's t-test (one-sample / paired / Welch two-sample). Port of utilities.tTest.

    Returns ``testType``, ``meanDiff``, ``tStat``, ``df``, ``pValue``, ``ci``
    (a 2-element CI at level ``alpha``), ``reject`` and ``se``. NaNs are dropped
    per vector, pairwise for the paired test. Two-sample uses Welch's unequal-variance df.
    """
    if tail not in ("both", "left", "right"):
        raise ValueError("tail must be both/left/right")
    xv = np.asarray(x, dtype=float).ravel()
    xv = xv[~np.isnan(xv)]

    if y is None:
        test_type = "one-sample"
        n = xv.size
        if n < 2:
            raise ValueError(f"t_test requires at least 2 finite observations (got {n})")
        flat = is_constant(xv)
        s = 0.0 if flat else float(np.std(xv, ddof=1))
        se = s / math.sqrt(n)
        mean_diff = exact_mean(xv) - mu
        df = float(n - 1)
    elif paired:
        # A pair is dropped when either value is NaN (departure from MATLAB
        # tTest, which drops per vector and so mis-pairs the rows).
        x_all = np.asarray(x, dtype=float).ravel()
        yv = np.asarray(y, dtype=float).ravel()
        if x_all.size != yv.size:
            raise ValueError("paired test requires equal-length vectors")
        keep = ~(np.isnan(x_all) | np.isnan(yv))
        xv, yv = x_all[keep], yv[keep]
        test_type = "paired"
        d = xv - yv
        n = d.size
        if n < 2:
            raise ValueError(f"paired t_test requires at least 2 finite pairs (got {n})")
        # y = x + c differs from c only by the round-off of x and y.
        flat = float(np.sum((d - np.mean(d)) ** 2)) <= negligible_ss(np.concatenate([xv, yv]))
        s = 0.0 if flat else float(np.std(d, ddof=1))
        se = s / math.sqrt(n)
        mean_diff = float(np.mean(d))
        df = float(n - 1)
    else:
        yv = np.asarray(y, dtype=float).ravel()
        yv = yv[~np.isnan(yv)]
        test_type = "two-sample"
        n1, n2 = xv.size, yv.size
        if n1 < 2 or n2 < 2:
            raise ValueError(
                f"two-sample t_test requires >= 2 observations per group (got {n1}, {n2})"
            )
        flat = is_constant(xv) and is_constant(yv)
        s1 = 0.0 if is_constant(xv) else float(np.std(xv, ddof=1))
        s2 = 0.0 if is_constant(yv) else float(np.std(yv, ddof=1))
        v1, v2 = s1**2 / n1, s2**2 / n2
        se = math.sqrt(v1 + v2)
        mean_diff = exact_mean(xv) - exact_mean(yv)
        df = (float(n1 + n2 - 2) if flat
              else (v1 + v2) ** 2 / (v1**2 / (n1 - 1) + v2**2 / (n2 - 1)))

    if flat:  # no spread: t would be 0/0 or x/0
        if mean_diff != 0.0:
            raise ValueError(
                "t_test cannot run: the data have no spread (every value or paired "
                "difference is the same)"
            )
        # Nothing differs from the null: not significant, whatever the tail.
        t_stat, p_value = 0.0, 1.0
    else:
        t_stat = mean_diff / se
        if tail == "both":
            p_value = float(_t_p2(np.asarray(t_stat), df))
        elif tail == "right":
            p_value = float(_t_sf(np.asarray(t_stat), df))
        else:  # left
            p_value = float(_t_cdf(np.asarray(t_stat), df))

    t_crit = _t_inv(1.0 - alpha / 2.0, df)
    ci = np.array([mean_diff - t_crit * se, mean_diff + t_crit * se])
    return {
        "testType": test_type,
        "meanDiff": mean_diff,
        "tStat": t_stat,
        "df": df,
        "pValue": p_value,
        "ci": ci,
        "reject": bool(p_value < alpha),
        "se": se,
    }


def anova1(
    groups: list[NDArray[np.float64]],
    *,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """One-way ANOVA on a list of group vectors. Port of utilities.anova1.

    Returns the F-statistic and its p-value, the between/within/total sums of
    squares and mean squares, per-group means and counts, the grand mean and the
    reject flag. NaNs are dropped; empty groups are removed before the test.
    """
    cleaned: list[NDArray[np.float64]] = []
    for g in groups:
        gv = np.asarray(g, dtype=float).ravel()
        gv = gv[~np.isnan(gv)]
        if gv.size >= 1:
            cleaned.append(gv)
    k = len(cleaned)
    if k < 2:
        raise ValueError(f"ANOVA requires at least 2 non-empty groups (got {k})")

    group_n = np.array([g.size for g in cleaned], dtype=float)
    group_means = np.array([exact_mean(g) for g in cleaned])
    total_n = int(group_n.sum())
    grand_mean = (
        float(group_means[0]) if is_constant(group_means)
        else float(np.sum(group_means * group_n) / total_n)
    )
    ss_between = float(np.sum(group_n * (group_means - grand_mean) ** 2))
    ss_within = float(
        sum(float(np.sum((g - m) ** 2)) for g, m in zip(cleaned, group_means, strict=True))
    )
    ss_total = ss_between + ss_within
    df1 = k - 1
    df2 = total_n - k
    if df2 < 1:
        raise ValueError(f"need more observations than groups (N={total_n}, k={k})")
    ms_between = ss_between / df1
    ms_within = ss_within / df2
    if ms_within == 0:
        f_stat = 0.0 if ms_between == 0 else float("inf")
        p_value = 1.0 if ms_between == 0 else 0.0
    else:
        f_stat = ms_between / ms_within
        p_value = _f_sf(f_stat, df1, df2)

    return {
        "fStat": f_stat,
        "df1": df1,
        "df2": df2,
        "pValue": p_value,
        "ssBetween": ss_between,
        "ssWithin": ss_within,
        "ssTotal": ss_total,
        "msBetween": ms_between,
        "msWithin": ms_within,
        "groupMeans": group_means,
        "groupN": group_n,
        "grandMean": grand_mean,
        "reject": bool(p_value < alpha),
        "effectSizes": anova_effect_sizes([
            {"source": "Between", "SS": ss_between, "df": df1},
            {"source": "Within", "SS": ss_within, "df": df2},
            {"source": "Total", "SS": ss_total, "df": total_n - 1},
        ]),
    }


def pca_analysis(
    x: NDArray[np.float64],
    *,
    center: bool = True,
    scale: bool = False,
    num_components: int = 0,
) -> dict[str, Any]:
    """Principal component analysis via SVD. Port of utilities.pcaAnalysis.

    Returns the loadings (``coeff``, p×k), ``score`` (n×k), eigenvalues
    (``latent``), percent/cumulative variance ``explained``/``cumulative``, the
    centering ``mu`` and scaling ``sigma``, and the ``singular`` values. Each
    component's sign is fixed so its largest-magnitude loading is positive,
    making the decomposition deterministic (resolves SVD sign ambiguity).
    """
    xa = np.asarray(x, dtype=float)
    if xa.size == 0:
        raise ValueError("X must be non-empty")
    if xa.ndim != 2:
        raise ValueError("X must be a 2-D matrix (observations x variables)")
    n, p = xa.shape
    if n < 2:
        raise ValueError(f"need at least 2 observations (rows), got {n}")
    if not np.all(np.isfinite(xa)):
        # NaN/Inf makes np.linalg.svd raise an opaque "SVD did not converge".
        raise ValueError("X must contain only finite values (found NaN or Inf)")

    mu = xa.mean(axis=0) if center else np.zeros(p)
    xc = xa - mu
    constant = np.ptp(xa, axis=0) == 0
    if center:
        xc[:, constant] = 0.0  # the mean of a constant column can be off by rounding
    if scale:
        sigma = xc.std(axis=0, ddof=1)
        sigma[(sigma == 0) | constant] = 1.0
        xc = xc / sigma
    else:
        sigma = np.ones(p)

    u, sv, vt = np.linalg.svd(xc, full_matrices=False)
    v = vt.T
    latent = sv**2 / max(n - 1, 1)
    total_var = float(latent.sum())
    explained = np.zeros_like(latent) if total_var == 0 else 100.0 * latent / total_var
    score = u * sv  # U .* sv' (column scaling), avoids forming the diagonal

    for j in range(v.shape[1]):
        idx = int(np.argmax(np.abs(v[:, j])))
        if v[idx, j] < 0:
            v[:, j] = -v[:, j]
            score[:, j] = -score[:, j]

    k = latent.size
    if num_components > 0:
        k = min(num_components, k)
        v, score, latent, explained, sv = (
            v[:, :k],
            score[:, :k],
            latent[:k],
            explained[:k],
            sv[:k],
        )

    return {
        "coeff": v,
        "score": score,
        "latent": latent,
        "explained": explained,
        "cumulative": np.cumsum(explained),
        "mu": mu,
        "sigma": sigma,
        "singular": sv,
    }
