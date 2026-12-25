"""ARIMA(p, d, q) fit and forecast (GAP_AUDIT_9 G13, priority 5).

A thin, bounded wrapper over statsmodels ``tsa.arima.model.ARIMA`` (BSD-3;
optional ``[stats]`` extra, already a dependency of GLM/survival: no new
dependency, decision D8 not triggered). Exact Gaussian maximum likelihood by
the Kalman filter; ``d`` differences are part of the model (the parameters are
fitted to the differenced series, which is its exact likelihood), and the
forecast is on the original scale.

Bounds (fail closed): p, q <= 5, d <= 2; a constant is allowed only for d = 0
(with d >= 1 it would be a deterministic drift, which this tool does not
offer); at most 10 000 points and a horizon of at most max(1, n) steps.
"""

from __future__ import annotations

import warnings
from typing import Any

import numpy as np
from numpy.typing import NDArray
from scipy import stats

from quantized.extras_hint import install_hint
from quantized.heavy_import import heavy_imports

__all__ = ["fit_arima"]

MAX_ARIMA_POINTS = 10_000


def _scales(y: NDArray[np.float64], diffs: NDArray[np.float64], d: int) -> list[float]:
    """Units to try the optimiser in: it is only well conditioned when the
    innovations are of order one (sigma2 ~ 1e-10 for a pressure log in torr fails
    to converge), and their size is not known before the fit. The spread of the
    differences suits most series, their RMS a steady drift, the spread of the
    levels an ordinary stationary one; candidates within 2x count once."""
    candidates = [float(np.std(diffs))]
    if d:
        candidates += [float(np.sqrt(np.mean(diffs**2))), float(np.std(y))]
    else:  # a fallback when the fit at the series' own spread breaks down
        candidates.append(float(np.std(np.diff(y))))
    out: list[float] = []
    for c in candidates:
        if c > 0.0 and all(not 0.5 <= c / kept <= 2.0 for kept in out):
            out.append(c)
    if not out:
        raise ValueError("the values are too small to fit: rescale the series")
    return out


def _filter_is_sound(res: Any) -> bool:
    """A one-step forecast variance can never be below the innovation variance.
    Near a unit root the Kalman filter can break down (variance 0) and report a
    spuriously HIGH likelihood, which must not win the comparison."""
    var = np.asarray(res.filter_results.forecasts_error_cov[0, 0], dtype=float)
    return bool(np.all(np.isfinite(var)) and np.all(var >= float(res.params[-1]) * (1 - 1e-3)))


def _exact_filter(model: Any) -> Any:
    """statsmodels freezes the Kalman filter once it changes by under an ABSOLUTE
    1e-19; with a small sigma2 in model units that happens after a few steps and
    the likelihood is wrong by hundreds. 0 switches the shortcut off."""
    model.ssm.tolerance = 0
    return model


def _best_fit(
    model: Any,
    target: NDArray[np.float64],
    scales: list[float],
    order: tuple[int, int],
    trend: str,
) -> tuple[Any, float, list[str]]:
    """The ARMA fit of highest likelihood (in the data's own unit) over ``scales``."""
    best: tuple[float, Any, float, list[str]] | None = None
    for own in scales:
        # Rounding alone decides whether a fit ends in a broken-down filter (about 1
        # in 12 for a strong drift), so one that does is repeated in a nearby unit.
        for scale in (own, 0.7 * own, 1.4 * own):
            with warnings.catch_warnings(record=True) as caught:
                warnings.simplefilter("always")
                try:
                    arma = model(target / scale, order=(order[0], 0, order[1]), trend=trend)
                    res = _exact_filter(arma).fit()
                except np.linalg.LinAlgError:
                    continue
            loglik = float(res.llf) - float(res.nobs_effective) * float(np.log(scale))
            if not (np.isfinite(loglik) and _filter_is_sound(res)):
                continue
            if best is None or loglik > best[0] + 1e-6:
                notes = list(dict.fromkeys(str(w.message).splitlines()[0] for w in caught))
                best = (loglik, res, scale, notes)
            break
    if best is None:
        raise ValueError("the ARIMA fit failed numerically; try a lower order or difference once")
    return best[1], best[2], best[3]


def fit_arima(
    y: NDArray[np.float64],
    order: tuple[int, int, int],
    trend: str = "auto",
    steps: int = 10,
    alpha: float = 0.05,
) -> dict[str, Any]:
    p, d, q = order
    if not (0 <= p <= 5 and 0 <= q <= 5 and 0 <= d <= 2):
        raise ValueError("order must satisfy 0 <= p <= 5, 0 <= d <= 2, 0 <= q <= 5")
    if trend not in ("auto", "n", "c"):
        raise ValueError("trend must be 'auto', 'n' (no constant) or 'c' (constant)")
    if trend == "c" and d > 0:
        raise ValueError("a constant is only available with d = 0")
    if not 0.0 < alpha < 1.0:
        raise ValueError("alpha must be between 0 and 1")
    y = np.asarray(y, dtype=float)
    n = y.size
    if n > MAX_ARIMA_POINTS:
        raise ValueError(
            f"ARIMA is limited to {MAX_ARIMA_POINTS} points; decimate the series first"
        )
    if n < max(20, 3 * (p + q + d + 1)):
        raise ValueError(f"too few points ({n}) for ARIMA({p},{d},{q})")
    if not 0 <= steps <= n:
        raise ValueError("forecast steps must be between 0 and the series length")
    use_trend = "c" if trend == "c" or (trend == "auto" and d == 0) else "n"
    try:
        with heavy_imports("statsmodels.tsa.arima.model"):
            from statsmodels.tsa.arima.model import ARIMA
    except ImportError as exc:
        raise RuntimeError(
            f"ARIMA needs statsmodels, which is missing. {install_hint('stats')}"
        ) from exc
    # For d >= 1 the parameters are fitted to the d-th differences: that is the
    # exact likelihood of the model, where a fit on the levels approximates the
    # unknown starting level and goes wrong when the drift is large.
    # base is what the model cannot see (a level for d >= 1, also a straight
    # line for d = 2, the mean when a constant is fitted), removed so a large
    # offset does not swamp the arithmetic.
    diffs = np.diff(y, d)
    # differences that vary only by the rounding of the levels are constant
    noise = 2.0 ** (d + 1) * np.finfo(float).eps * float(np.max(np.abs(y)))
    if not float(np.ptp(diffs)) > noise:
        what = "the series" if d == 0 else f"the series differenced {d} time(s)"
        raise ValueError(f"{what} is constant: there is nothing to fit")
    level = float(np.mean(y)) if use_trend == "c" else float(y[0]) if d else 0.0
    slope = float(y[1] - y[0]) if d == 2 else 0.0
    base = level + slope * np.arange(n + steps, dtype=float)
    target = diffs if d else y - level
    res, scale, notes = _best_fit(ARIMA, target, _scales(y, diffs, d), (p, q), use_trend)
    nobs = float(res.nobs_effective)
    shift = nobs * float(np.log(scale))
    # the model on the levels, at the fitted parameters: predictions and forecasts
    full = res
    if d:
        # in units of the fitted sigma, so the filter's vague starting level
        # (variance 1e6 in model units) stays vague
        sigma = float(np.sqrt(res.params[-1]))
        unit = scale * sigma
        model = ARIMA((y - base[:n]) / unit, order=(p, d, q), trend="n")
        full = _exact_filter(model).smooth(np.append(res.params[:-1], 1.0), cov_type="none")
    else:
        unit = scale
    names = list(res.param_names)
    # unit power of `scale` of each parameter: const 1, sigma2 2, ARMA terms 0
    power = np.array([2 if nm == "sigma2" else 1 if nm == "const" else 0 for nm in names])
    mult = scale**power
    se = np.asarray(res.bse, dtype=float) * mult
    params = np.asarray(res.params, dtype=float) * mult
    pvals = np.array(res.pvalues, dtype=float)
    if use_trend == "c":  # the constant is the process mean: put the level back
        i_const = names.index("const")
        params[i_const] += level
        pvals[i_const] = 2.0 * stats.norm.sf(abs(params[i_const] / se[i_const]))
    table = [
        {"name": nm, "estimate": float(v), "se": float(s), "p": float(pv)}
        for nm, v, s, pv in zip(names, params, se, pvals, strict=True)
    ]
    fitted = np.asarray(full.fittedvalues, dtype=float) * unit + base[:n]
    resid = np.asarray(full.resid, dtype=float) * unit
    # The first d one-step predictions come from the diffuse start (statsmodels
    # reports 0 or an arbitrary level there): not predictions, so not shown.
    fitted[:d] = np.nan
    resid[:d] = np.nan
    out: dict[str, Any] = {
        "order": [p, d, q],
        "trend": use_trend,
        "n": n,
        "params": table,
        "sigma2": float(params[-1]),
        "loglik": float(res.llf) - shift,
        "aic": float(res.aic) + 2.0 * shift,
        "bic": float(res.bic) + 2.0 * shift,
        "alpha": alpha,
        "fitted": fitted.tolist(),
        "residual": resid.tolist(),
        "notes": notes,
    }
    if steps:
        fc = full.get_forecast(steps)
        ci = np.asarray(fc.conf_int(alpha=alpha), dtype=float)
        out["forecast"] = {
            "mean": (np.asarray(fc.predicted_mean, dtype=float) * unit + base[n:]).tolist(),
            "lower": (ci[:, 0] * unit + base[n:]).tolist(),
            "upper": (ci[:, 1] * unit + base[n:]).tolist(),
        }
    return out
