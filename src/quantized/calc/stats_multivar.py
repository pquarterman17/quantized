"""Multivariate statistics: multiple linear regression + correlation matrices.

ORIGIN_GAP_PLAN #27 — new capability beyond MATLAB parity, numpy/scipy only.
Result-dict key names mirror ``calc.stats.lin_regress`` so downstream code
(routes, future report sheets) treats simple and multiple regression alike;
the single-predictor case is validated against ``lin_regress`` (itself
golden-verified vs MATLAB) in ``tests/test_calc_stats_multivar.py``.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from numpy.typing import NDArray

from quantized.calc.stats import _f_sf, _t_inv, _t_p2

_EPS = float(np.finfo(float).tiny)


def _as_matrix(columns: list[NDArray[np.float64]] | NDArray[np.float64]) -> NDArray[np.float64]:
    """Stack same-length 1-D columns into an (n, k) matrix (validates lengths)."""
    if isinstance(columns, np.ndarray) and columns.ndim == 2:
        return np.asarray(columns, dtype=float)
    cols = [np.asarray(c, dtype=float).ravel() for c in columns]
    if len(cols) < 1:
        raise ValueError("need at least one column")
    n = cols[0].size
    if any(c.size != n for c in cols):
        raise ValueError("all columns must have the same length")
    return np.column_stack(cols)


_RANK_TOL = 1e-10


def _ols(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[NDArray[np.float64], NDArray[np.float64]]:
    """OLS with intercept: ``(coefficients, diag((X'X)^-1))``, intercept first.

    Solved by SVD of the centred, unit-norm predictors, not the normal
    equations: those silently returned wrong coefficients for collinear or
    constant predictors (no ``LinAlgError`` is raised for a matrix that is
    singular only up to rounding) and for badly scaled ones such as x, x^2.
    """
    singular = "regression is singular -- a predictor is constant or predictors are collinear"
    mean = np.asarray(x.mean(axis=0), dtype=float)
    xc = x - mean
    norm = np.asarray(np.linalg.norm(xc, axis=0), dtype=float)
    if np.any(np.ptp(x, axis=0) == 0) or np.any(norm == 0):
        raise ValueError(singular)
    u, sv, vt = np.linalg.svd(xc / norm, full_matrices=False)
    if sv[-1] <= _RANK_TOL * sv[0]:
        raise ValueError(singular)
    w = vt.T / sv / norm[:, None]  # w w' = (Xc' Xc)^-1
    slopes = w @ (u.T @ (y - y.mean()))
    b0 = y.mean() - mean @ slopes
    var0 = 1.0 / y.size + float(np.sum((mean @ w) ** 2))
    return (
        np.asarray(np.concatenate([[b0], slopes]), dtype=float),
        np.asarray(np.concatenate([[var0], np.sum(w**2, axis=1)]), dtype=float),
    )


def multiple_regression(
    predictors: list[NDArray[np.float64]] | NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    alpha: float = 0.05,
) -> dict[str, Any]:
    """Multiple linear regression ``y = b0 + b1·x1 + … + bk·xk`` with inference.

    ``predictors`` is a list of k same-length columns (or an (n, k) matrix);
    the intercept is always included. Returns coefficients (intercept first),
    standard errors, t-stats/p-values, confidence intervals, R²/adjusted R²,
    the overall F-test, RMSE, residuals and fitted values — the same key
    vocabulary as ``lin_regress``. Rows containing any non-finite value are
    dropped (listwise deletion).
    """
    xmat0 = _as_matrix(predictors)
    yv = np.asarray(y, dtype=float).ravel()
    if yv.size != xmat0.shape[0]:
        raise ValueError(f"y length {yv.size} != predictor length {xmat0.shape[0]}")
    keep = np.isfinite(yv) & np.all(np.isfinite(xmat0), axis=1)
    xmat0, yv = xmat0[keep], yv[keep]
    n, k = xmat0.shape
    if n < k + 2:
        raise ValueError(f"need at least {k + 2} complete rows for {k} predictors")

    xmat = np.column_stack([np.ones(n), xmat0])
    coeffs, inv_diag = _ols(xmat0, yv)
    y_fit = np.asarray(xmat @ coeffs, dtype=float)
    residuals = np.asarray(yv - y_fit, dtype=float)
    df = n - (k + 1)

    ss_res = float(np.sum(residuals**2))
    ss_tot = float(np.sum((yv - np.mean(yv)) ** 2))
    ss_reg = ss_tot - ss_res
    r2 = 1.0 - ss_res / max(ss_tot, _EPS)
    _adj_denom = ss_tot / (n - 1)
    r2_adj = 1.0 - (ss_res / df) / _adj_denom if _adj_denom != 0.0 else float("nan")
    mse = ss_res / df
    f_stat = (ss_reg / k) / max(mse, _EPS)

    se = np.asarray(np.sqrt(mse * inv_diag), dtype=float)
    t_stats = np.asarray(coeffs / np.maximum(se, _EPS), dtype=float)
    p_values = np.asarray(_t_p2(t_stats, df), dtype=float)
    t_crit = _t_inv(1.0 - alpha / 2.0, df)

    return {
        "coeffs": coeffs,  # intercept first, then one per predictor
        "se": se,
        "tStats": t_stats,
        "pValues": p_values,
        "ciLow": np.asarray(coeffs - t_crit * se, dtype=float),
        "ciHigh": np.asarray(coeffs + t_crit * se, dtype=float),
        "R2": r2,
        "R2adj": r2_adj,
        "fStat": f_stat,
        "fPvalue": _f_sf(f_stat, k, df),
        "RMSE": math.sqrt(mse),
        "residuals": residuals,
        "yFit": y_fit,
        "N": n,
        "df": df,
        "alpha": alpha,
    }


def _intercept_only(y: NDArray[np.float64], *, alpha: float = 0.05) -> dict[str, Any] | None:
    """The constant model ``y = b0``, in :func:`multiple_regression`'s shape.

    The overall F test compares a model with the constant one, so it is absent
    (None) here. None when fewer than 2 rows leave no error estimate.
    """
    n = y.size
    if n < 2:
        return None
    mean = float(np.mean(y))
    residuals = np.asarray(y - mean, dtype=float)
    mse = float(np.sum(residuals**2)) / (n - 1)
    coeffs = np.array([mean])
    se = np.array([math.sqrt(mse / n)])
    t_stats = np.asarray(coeffs / np.maximum(se, _EPS), dtype=float)
    half = _t_inv(1.0 - alpha / 2.0, n - 1) * se
    return {
        "coeffs": coeffs,
        "se": se,
        "tStats": t_stats,
        "pValues": np.asarray(_t_p2(t_stats, n - 1), dtype=float),
        "ciLow": np.asarray(coeffs - half, dtype=float),
        "ciHigh": np.asarray(coeffs + half, dtype=float),
        "R2": 0.0,
        "R2adj": 0.0,
        "fStat": None,
        "fPvalue": None,
        "RMSE": math.sqrt(mse),
        "residuals": residuals,
        "yFit": np.full(n, mean),
        "N": n,
        "df": n - 1,
        "alpha": alpha,
    }


def _rankdata(x: NDArray[np.float64]) -> NDArray[np.float64]:
    """Average ranks (ties share the mean rank) — Spearman's transform."""
    order = np.argsort(x, kind="stable")
    ranks = np.empty(x.size, dtype=float)
    sx = x[order]
    i = 0
    while i < x.size:
        j = i
        while j + 1 < x.size and sx[j + 1] == sx[i]:
            j += 1
        ranks[order[i : j + 1]] = 0.5 * (i + j) + 1.0
        i = j + 1
    return ranks


def correlation_matrix(
    columns: list[NDArray[np.float64]] | NDArray[np.float64],
    *,
    method: str = "pearson",
) -> dict[str, Any]:
    """Pairwise correlation matrix with significance.

    ``method='pearson'`` (linear) or ``'spearman'`` (rank). p-values from the
    exact t-transform ``t = r·sqrt((n-2)/(1-r²))`` with n-2 dof (the classic
    test, as in MATLAB corrcoef); the diagonal is r=1, p=1 by convention for
    variables with non-zero variance. A constant variable has undefined r and
    p against every variable, including itself, and is returned as NaN.
    Rows containing any non-finite value are dropped (listwise deletion).
    """
    if method not in ("pearson", "spearman"):
        raise ValueError(f'method must be "pearson" or "spearman", got "{method}"')
    data = _as_matrix(columns)
    data = data[np.all(np.isfinite(data), axis=1)]
    n, k = data.shape
    if k < 2:
        raise ValueError("correlation needs at least 2 columns")
    if n < 3:
        raise ValueError("correlation needs at least 3 complete rows")
    if method == "spearman":
        data = np.column_stack([_rankdata(data[:, j]) for j in range(k)])

    constant = np.all(data == data[0], axis=0)
    with np.errstate(invalid="ignore", divide="ignore"):
        r = np.asarray(np.corrcoef(data, rowvar=False), dtype=float)
    # Make the degenerate contract explicit rather than inheriting whatever a
    # numpy version happens to emit for zero / zero covariance normalization.
    r[constant, :] = np.nan
    r[:, constant] = np.nan
    # t-transform off-diagonal; clamp so |r|=1 gives p=0 instead of a 0-division.
    rr = np.clip(r, -1.0, 1.0)
    denom = np.maximum(1.0 - rr**2, _EPS)
    # |r|==1 floors denom to _EPS, so (n-2)/denom overflows to +inf for larger
    # n. That is intentional: sqrt(inf)=inf and _t_cdf(inf)=1 give the exact
    # p=0. Suppress the expected overflow rather than raise the floor — a bigger
    # floor would, for dof=1 (heavy Cauchy tail), turn that exact 0 into a
    # spurious ~1e-7.
    with np.errstate(over="ignore", divide="ignore"):
        t = np.abs(rr) * np.sqrt((n - 2) / denom)
    p = np.asarray(_t_p2(t, n - 2), dtype=float)
    diagonal = np.arange(k)
    p[diagonal[~constant], diagonal[~constant]] = 1.0
    p[diagonal[constant], diagonal[constant]] = np.nan

    return {"r": r, "p": p, "N": n, "method": method}


def partial_correlation(
    columns: list[NDArray[np.float64]] | NDArray[np.float64],
) -> dict[str, Any]:
    """Partial correlation of every pair, controlling for ALL other columns.

    Computed from the precision matrix: ``r_ij·rest = -P_ij / sqrt(P_ii·P_jj)``
    with ``P = inv(corrcoef)``. Constant or collinear columns are refused.
    """
    data = _as_matrix(columns)
    data = data[np.all(np.isfinite(data), axis=1)]
    n, k = data.shape
    if k < 3:
        raise ValueError("partial correlation needs at least 3 columns (a control variable)")
    if n < k + 2:
        raise ValueError(f"partial correlation needs at least {k + 2} complete rows")
    if np.any(np.ptp(data, axis=0) == 0):
        raise ValueError("partial correlation is undefined for a constant column; drop it")
    r = np.corrcoef(data, rowvar=False)
    eig = np.linalg.eigvalsh(r)
    if eig[0] <= _RANK_TOL**2 * eig[-1] or eig[0] <= 4 * k * np.finfo(float).eps:
        raise ValueError(
            "partial correlation is undefined: the columns are collinear "
            "(one is a linear combination of the others)"
        )
    prec = np.asarray(np.linalg.pinv(r), dtype=float)
    d = np.sqrt(np.maximum(np.outer(np.diag(prec), np.diag(prec)), _EPS))
    partial = np.asarray(-prec / d, dtype=float)
    np.fill_diagonal(partial, 1.0)
    return {"r": partial, "N": n, "controlled": k - 2}


def _identifiable(
    x: NDArray[np.float64], y: NDArray[np.float64]
) -> tuple[list[int], list[int]]:
    """``(kept, excluded)`` columns: each is kept, in order, if it can be fitted
    together with those kept before it."""
    kept: list[int] = []
    excluded: list[int] = []
    for j in range(x.shape[1]):
        try:
            _ols(x[:, [*kept, j]], y)
        except ValueError:
            excluded.append(j)
        else:
            kept.append(j)
    return kept, excluded


def _subset_criterion(
    x: NDArray[np.float64], y: NDArray[np.float64], idx: list[int], criterion: str
) -> float:
    """AIC/BIC of the OLS model using predictor columns ``idx`` (RSS form).

    AIC = n·ln(SSE/n) + 2p, BIC = n·ln(SSE/n) + p·ln(n), p = len(idx) + 1
    (intercept). Constant-only model when ``idx`` is empty. +inf for a
    singular subset so the search simply never selects it.
    """
    n = y.size
    if idx:
        try:
            fit = multiple_regression(x[:, idx], y)
        except ValueError:
            return float("inf")
        sse = float(np.sum(np.asarray(fit["residuals"]) ** 2))
    else:
        sse = float(np.sum((y - np.mean(y)) ** 2))
    # Residuals at rounding level are an exact fit: floored, so that a smaller
    # rounding error does not count as a better model and admit a noise term.
    sst = float(np.sum((y - np.mean(y)) ** 2))
    round_off = n * (16.0 * np.finfo(float).eps * float(np.max(np.abs(y)))) ** 2
    sse = max(sse, 1e-24 * sst, float(round_off), _EPS)
    p = len(idx) + 1
    penalty = 2.0 * p if criterion == "aic" else p * math.log(n)
    return n * math.log(sse / n) + penalty


def stepwise_regression(
    predictors: list[NDArray[np.float64]] | NDArray[np.float64],
    y: NDArray[np.float64],
    *,
    criterion: str = "aic",
    direction: str = "forward",
) -> dict[str, Any]:
    """Stepwise predictor selection over :func:`multiple_regression`.

    ``direction='forward'`` starts from the intercept-only model and adds the
    predictor that most improves the criterion; ``'backward'`` starts from the
    full model and drops the worst; ``'both'`` is forward with a drop pass
    after every addition. Stops when no single move improves the criterion.
    Returns the selected column indices (original order), the search history,
    and the refitted final model. An empty selection gives the intercept-only
    model (None only when there are fewer than 2 complete rows).
    """
    if criterion not in ("aic", "bic"):
        raise ValueError(f'criterion must be "aic" or "bic", got "{criterion}"')
    if direction not in ("forward", "backward", "both"):
        raise ValueError(f'direction must be forward/backward/both, got "{direction}"')
    xmat = _as_matrix(predictors)
    yv = np.asarray(y, dtype=float).ravel()
    if yv.size != xmat.shape[0]:
        raise ValueError(f"y length {yv.size} != predictor length {xmat.shape[0]}")
    keep = np.isfinite(yv) & np.all(np.isfinite(xmat), axis=1)
    xmat, yv = xmat[keep], yv[keep]
    k = xmat.shape[1]

    selected = list(range(k)) if direction == "backward" else []
    # The full model cannot be fitted with a redundant column in it: leave such
    # columns out of the backward start, and list them among the steps.
    excluded: list[int] = []
    if direction == "backward" and yv.size >= k + 2:
        selected, excluded = _identifiable(xmat, yv)
    current = _subset_criterion(xmat, yv, selected, criterion)
    history: list[dict[str, Any]] = [
        {"action": "excluded (constant or collinear)", "index": j, "criterion": current}
        for j in excluded
    ]
    history.append({"action": "start", "index": None, "criterion": current})

    def best_add() -> tuple[int, float] | None:
        cands = [
            (j, _subset_criterion(xmat, yv, sorted([*selected, j]), criterion))
            for j in range(k)
            if j not in selected
        ]
        if not cands:
            return None
        j, c = min(cands, key=lambda t: t[1])
        return (j, c) if c < current else None

    def best_drop() -> tuple[int, float] | None:
        cands = [
            (j, _subset_criterion(xmat, yv, [i for i in selected if i != j], criterion))
            for j in selected
        ]
        if not cands:
            return None
        j, c = min(cands, key=lambda t: t[1])
        return (j, c) if c < current else None

    for _ in range(4 * k + 4):  # generous bound; each move strictly improves
        move = best_drop() if direction == "backward" else best_add()
        action = "drop" if direction == "backward" else "add"
        if move is None and direction == "both":
            move, action = best_drop(), "drop"
        if move is None:
            break
        j, current = move
        if action == "add":
            selected = sorted([*selected, j])
        else:
            selected = [i for i in selected if i != j]
        history.append({"action": action, "index": j, "criterion": current})

    model = multiple_regression(xmat[:, selected], yv) if selected else _intercept_only(yv)
    return {
        "selected": selected,
        "criterion": criterion,
        "criterion_value": current,
        "direction": direction,
        "history": history,
        "model": model,
        "n_candidates": k,
    }
