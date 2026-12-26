"""Second round of the life-data / time-series numerical audit.

References are hand-written likelihoods maximised with scipy, exact fractions,
and the unit invariance of a likelihood; the data are deterministic.
"""

from __future__ import annotations

from fractions import Fraction

import numpy as np
import pytest
from scipy import optimize, stats
from statsmodels.tsa.arima.model import ARIMA

from quantized.calc.stats_life import fit_life
from quantized.calc.stats_life_byx import fit_life_by_x
from quantized.calc.stats_life_interval import fit_life_interval
from quantized.calc.ts_acf import correlogram
from quantized.calc.ts_arima import fit_arima

# ---------------------------------------------------------------- life data


@pytest.mark.parametrize("n", [10, 24, 28, 30, 200])
def test_km_median_when_survival_is_exactly_one_half(n: int) -> None:
    """S(n/2) of a complete sample is exactly 1/2, so the median is n/2. The
    floating-point product sits a rounding error above 0.5 for many n."""
    exact = Fraction(1)
    for i in range(n // 2):
        exact *= Fraction(n - i - 1, n - i)
    assert exact == Fraction(1, 2)
    res = fit_life(np.arange(1.0, n + 1), np.zeros(n))
    assert res["kaplan_meier"]["median"] == n / 2


@pytest.mark.parametrize("dist", ["weibull", "lognormal", "loglogistic", "sev"])
@pytest.mark.parametrize(
    ("lower", "upper"),
    [
        ([0, 0, 0, 10, 10, 10], [10, 10, 10, None, None, None]),
        ([5, 5, 5, 10, 10], [10, 10, 10, None, None]),
        ([0, 0, 10, 0, 20, 20], [10, 10, None, 20, None, None]),
    ],
    ids=["one inspection", "one interval", "inverted current status"],
)
def test_interval_data_that_do_not_determine_the_spread_are_refused(
    dist: str, lower: list[float], upper: list[float | None]
) -> None:
    """These used to divide by zero, or (smallest extreme value) return a fit
    with sigma = 0.34 +- 544."""
    if dist == "sev" and lower[-1] == 20:
        # on t itself [0, 10] is the literal interval, so F(0) pins the spread down
        assert fit_life_interval(lower, upper, distribution=dist)["parameters"]
        return
    with pytest.raises(ValueError, match="spread|singular"):
        fit_life_interval(lower, upper, distribution=dist)


def test_two_inspection_times_still_fit_at_the_maximum() -> None:
    lower = [0.0, 0.0, 10.0, 10.0, 20.0, 20.0]
    upper = [10.0, 10.0, 20.0, 20.0, None, None]

    def nll(th: np.ndarray) -> float:
        cdf = stats.weibull_min(np.exp(-th[1]), scale=np.exp(th[0])).cdf
        f10, f20 = cdf(10.0), cdf(20.0)
        return -2.0 * float(np.log(f10) + np.log(f20 - f10) + np.log1p(-f20))

    want = optimize.minimize(
        nll, [3.0, 0.0], method="Nelder-Mead", options={"xatol": 1e-10, "fatol": 1e-12}
    )
    res = fit_life_interval(lower, upper, distribution="weibull")
    rows = {r["name"].split(" ")[0]: r for r in res["parameters"]}
    assert rows["mu"]["estimate"] == pytest.approx(want.x[0], abs=1e-6)
    assert rows["sigma"]["estimate"] == pytest.approx(np.exp(want.x[1]), rel=1e-6)


@pytest.mark.parametrize("dist", ["weibull", "lognormal", "loglogistic"])
def test_interval_fit_in_very_small_time_units(dist: str) -> None:
    lo = np.array([0.0, 20.0, 40.0, 40.0, 60.0, 80.0, 100.0, 140.0])
    up = np.array([20.0, 40.0, 60.0, 60.0, 80.0, 100.0, 140.0, 200.0])
    base = fit_life_interval(lo, up, distribution=dist)
    got = fit_life_interval(lo * 1e-15, up * 1e-15, distribution=dist)
    assert got["loglik"] == pytest.approx(base["loglik"], abs=1e-6)
    for g, b in zip(got["quantiles"], base["quantiles"], strict=True):
        assert g["time"] == pytest.approx(b["time"] * 1e-15, rel=1e-5)


# --------------------------------------------------------------- time series


@pytest.mark.parametrize(("value", "n"), [(0.1, 20), (1.0 / 3.0, 50), (0.7, 100)])
def test_a_constant_series_with_an_inexact_mean_is_refused(value: float, n: int) -> None:
    """mean([0.1] * 20) != 0.1, so the old zero-variance test passed rounding
    noise on as an autocorrelation of 0.95 (and as an ARIMA fit)."""
    y = np.full(n, value)
    with pytest.raises(ValueError, match="constant"):
        correlogram(y, 4)
    with pytest.raises(ValueError, match="constant"):
        fit_arima(y, (1, 0, 0))


@pytest.mark.parametrize("d", [1, 2])
def test_arima_refuses_a_series_that_is_constant_after_differencing(d: int) -> None:
    with pytest.raises(ValueError, match="constant"):
        fit_arima(0.1 * np.arange(60.0) ** (d - 1) + 5.0, (1, d, 0))


def _noise(n: int) -> np.ndarray:
    u = np.modf(np.abs(np.sin(np.arange(1, 2 * n + 1) * 12.9898)) * 43758.5453)[0]
    return np.asarray(np.sqrt(-2.0 * np.log(u[:n])) * np.cos(2.0 * np.pi * u[n:]))


def _ar1_exact(w: np.ndarray) -> tuple[float, float]:
    """(phi, sigma2) maximising the exact zero-mean Gaussian AR(1) likelihood."""

    def nll(phi: float) -> float:
        ss = (1.0 - phi**2) * w[0] ** 2 + np.sum((w[1:] - phi * w[:-1]) ** 2)
        return float(0.5 * w.size * np.log(ss / w.size) - 0.5 * np.log1p(-(phi**2)))

    phi = float(
        optimize.minimize_scalar(
            nll, bounds=(-0.999999999, 0.999999999), method="bounded", options={"xatol": 1e-12}
        ).x
    )
    ss = (1.0 - phi**2) * w[0] ** 2 + np.sum((w[1:] - phi * w[:-1]) ** 2)
    return phi, float(ss / w.size)


@pytest.mark.parametrize(("d", "offset"), [(1, 0.0), (1, 1e7), (2, 0.0), (2, 1e7)])
def test_arima_on_a_trending_series_matches_the_likelihood_of_its_differences(
    d: int, offset: float
) -> None:
    """ARIMA(1, d, 0) is AR(1) on the d-th differences. The series used to be
    scaled by the spread of its levels (the trend), which left an innovation
    variance near 1e-6 and a fit that did not converge to the maximum."""
    n = 200
    t = np.arange(n, dtype=float)
    w = _noise(n)
    for i in range(1, n):
        w[i] += 0.6 * w[i - 1]
    y = np.cumsum(w)
    y = offset + (1e3 * t + y if d == 1 else 5.0 * t**2 + np.cumsum(y))
    dy = np.diff(y, d)
    phi, sigma2 = _ar1_exact(dy)
    res = fit_arima(y, (1, d, 0), steps=1)
    est = {p["name"]: p["estimate"] for p in res["params"]}
    assert est["ar.L1"] == pytest.approx(phi, abs=1e-3)
    assert est["sigma2"] == pytest.approx(sigma2, rel=0.05)
    step = phi * dy[-1] + (y[-1] if d == 1 else 2.0 * y[-1] - y[-2])
    assert res["forecast"]["mean"][0] == pytest.approx(step, abs=0.05)


def test_arima_constant_and_forecast_shift_with_a_large_offset() -> None:
    w = _noise(200)
    for i in range(1, 200):
        w[i] += 0.6 * w[i - 1]
    base = fit_arima(w, (1, 0, 0), steps=3)
    got = fit_arima(w + 1e12, (1, 0, 0), steps=3)
    assert got["notes"] == []
    assert got["params"][0]["estimate"] - 1e12 == pytest.approx(
        base["params"][0]["estimate"], abs=1e-2
    )
    assert got["params"][1]["estimate"] == pytest.approx(base["params"][1]["estimate"], abs=1e-3)
    for key in ("mean", "lower", "upper"):
        np.testing.assert_allclose(
            np.array(got["forecast"][key]) - 1e12, base["forecast"][key], atol=1e-2
        )


def _ma1_loglik(w: np.ndarray, theta: float, sigma2: float) -> float:
    """Exact zero-mean Gaussian MA(1) log-likelihood from the full covariance."""
    n = w.size
    cov = np.eye(n) * (1.0 + theta**2) + (np.eye(n, k=1) + np.eye(n, k=-1)) * theta
    return float(stats.multivariate_normal(np.zeros(n), sigma2 * cov).logpdf(w))


def test_arima_ma_term_on_jittered_timestamps() -> None:
    """Steps of 1 with 1e-5 jitter and no drift term: the innovation is the size
    of the step, not of the jitter. Scaling by the jitter alone gave sigma2 = 1."""
    y = np.cumsum(1.0 + 1e-5 * _noise(200))
    w = np.diff(y)
    res = fit_arima(y, (0, 1, 1), steps=0)
    theta, sigma2 = (p["estimate"] for p in res["params"])
    assert res["loglik"] == pytest.approx(_ma1_loglik(w, theta, sigma2), abs=1e-3)
    best = optimize.minimize(
        lambda v: -_ma1_loglik(w, np.tanh(v[0]), np.exp(v[1])),
        [2.0, np.log(0.25)],
        method="Nelder-Mead",
        options={"maxiter": 400},
    )
    assert res["loglik"] >= -best.fun - 0.1


def test_arima_reported_likelihood_is_that_of_its_estimates_under_large_drift() -> None:
    y = np.cumsum(1.0 + 1e-5 * _noise(200))
    w = np.diff(y)
    res = fit_arima(y, (1, 1, 0), steps=2)
    phi, sigma2 = (p["estimate"] for p in res["params"])
    ss = (1.0 - phi**2) * w[0] ** 2 + np.sum((w[1:] - phi * w[:-1]) ** 2)
    exact = -0.5 * w.size * np.log(2.0 * np.pi * sigma2) + 0.5 * np.log1p(-(phi**2))
    assert res["loglik"] == pytest.approx(exact - 0.5 * ss / sigma2, abs=1e-2)
    np.testing.assert_allclose(np.array(res["forecast"]["mean"]) - y[-1], [1.0, 2.0], atol=1e-3)


@pytest.mark.parametrize(("drift", "seed"), [(30.0, 3), (3.0, 101)])
def test_arima_never_selects_a_broken_filter_likelihood(drift: float, seed: int) -> None:
    """Near a unit root one trial scale can leave a filter with zero forecast
    variance and a spuriously high likelihood: nan limits and a forecast of 32
    for a series standing at 1198. The seeds pick the two series that did so."""
    y = np.cumsum(drift + np.random.default_rng(seed).standard_normal(40))
    res = fit_arima(y, (2, 1, 2), steps=2)
    fc = res["forecast"]
    assert np.all(np.isfinite(fc["lower"])) and np.all(np.isfinite(fc["upper"]))
    np.testing.assert_allclose(fc["mean"], y[-1] + drift * np.arange(1, 3), atol=3.0)
    assert np.nanmax(np.abs(res["residual"][2:])) < 0.2 * drift + 5.0


def test_arima_residuals_when_the_differences_are_tiny_against_the_innovation() -> None:
    y = np.cumsum(np.cumsum(1e4 + np.random.default_rng(3).standard_normal(40)))
    res = fit_arima(y, (0, 2, 2), steps=1)
    sigma = np.sqrt(res["sigma2"])
    theta1, theta2 = res["params"][0]["estimate"], res["params"][1]["estimate"]
    w = np.diff(y, 2)
    # exact one-step prediction errors of the MA(2) on the second differences
    gamma = np.array([1 + theta1**2 + theta2**2, theta1 * (1 + theta2), theta2])
    cov = sum(
        g * (np.eye(w.size, k=k) + (np.eye(w.size, k=-k) if k else 0)) for k, g in enumerate(gamma)
    )
    chol = np.linalg.cholesky(cov)
    errors = np.diag(chol) * np.linalg.solve(chol, w)
    np.testing.assert_allclose(res["residual"][2:], errors, atol=0.02 * sigma)


def test_fit_life_by_x_with_a_regressor_far_from_zero() -> None:
    """Shifting a linear regressor moves only the intercept. This sample used to
    "not converge" unshifted."""
    x = np.repeat([2000.0, 2003.0, 2006.0, 2009.0], 4)
    e = np.random.default_rng(0).exponential(size=x.size)
    t = np.exp(5.0 - 0.1 * (x - 2000.0) + 0.3 * np.log(e))
    c = np.zeros(t.size)
    got = fit_life_by_x(t, c, x, transform="linear")
    want = fit_life_by_x(t, c, x - 2000.0, transform="linear")
    assert got["loglik"] == pytest.approx(want["loglik"], abs=1e-8)
    for i in (1, 2):
        assert got["parameters"][i]["estimate"] == pytest.approx(
            want["parameters"][i]["estimate"], rel=1e-6
        )
        assert got["parameters"][i]["se"] == pytest.approx(want["parameters"][i]["se"], rel=1e-5)


def test_arima_likelihood_is_not_frozen_by_the_filter_shortcut() -> None:
    """Drift of 1000 innovations a step: statsmodels' steady-state shortcut froze
    the filter and reported a likelihood 725 units above that of its estimates."""
    y = np.cumsum(1000.0 + np.random.default_rng(2021).standard_normal(50))
    res = fit_arima(y, (2, 1, 2), steps=0)
    est = [p["estimate"] for p in res["params"]]
    exact = ARIMA(np.diff(y) / np.sqrt(est[-1]), order=(2, 0, 2), trend="n")
    exact.ssm.tolerance = 0
    want = exact.loglike([*est[:-1], 1.0]) - 49 * 0.5 * np.log(est[-1])
    assert res["loglik"] == pytest.approx(want, abs=0.01)
    assert res["loglik"] > -100.0


def test_arima_fit_does_not_depend_on_the_last_bit_of_the_data() -> None:
    """The same series with its last bits changed: in about 1 of 12 the good fit's
    filter broke down and a likelihood 37 units worse (about -120) was reported
    instead. The good fits lie on a flat ridge, -94 to -80 depending on the platform."""
    y = np.cumsum(1000.0 + np.random.default_rng(2021).standard_normal(50))
    rng = np.random.default_rng(1)
    for _ in range(12):
        nudged = y * (1.0 + np.finfo(float).eps * rng.integers(-2, 3, y.size))
        assert fit_arima(nudged, (2, 1, 2), steps=0)["loglik"] > -100.0


@pytest.mark.parametrize(("span", "dist"), [(1e5, "weibull"), (1e5, "exponential")])
def test_fit_life_by_x_with_a_widely_spread_regressor(span: float, dist: str) -> None:
    """Rescaling a linear regressor rescales the slope and nothing else."""
    x = np.repeat([0.0, span / 3.0, span], 8)
    e = np.random.default_rng(1).exponential(size=x.size)
    t = np.exp(5.0 - 2.0 * x / span + 0.4 * np.log(e))
    c = (np.arange(x.size) % 5 == 4).astype(float)
    got = fit_life_by_x(t, c, x, transform="linear", distribution=dist)
    want = fit_life_by_x(t, c, x / span, transform="linear", distribution=dist)
    assert got["loglik"] == pytest.approx(want["loglik"], abs=1e-8)
    assert got["parameters"][1]["estimate"] * span == pytest.approx(
        want["parameters"][1]["estimate"], rel=1e-6
    )
    assert got["parameters"][1]["se"] * span == pytest.approx(
        want["parameters"][1]["se"], rel=1e-5
    )
