"""The exact polynomial solve (``fit_poly_rescue``) inside the solver that works in the
data's own units (``fit_scaling``): neither may undo what the other gives."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray
from scipy import stats

from quantized.calc.fit_stats import fit_bands
from quantized.calc.fitting import curve_fit

Arr = NDArray[np.float64]


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def _noise(n: int, seed: int = 0) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


@pytest.mark.parametrize("sy", [1e-9, 1.0, 1e9])
def test_a_strict_model_may_raise_any_error_at_the_polynomial_probes(sy: float) -> None:
    x = np.linspace(0, 10, 60)
    y = sy * (3 * np.exp(-x / 2) + 0.02 * _noise(60))

    def strict(xx: Arr, p: Arr) -> Arr:
        if not 0 < p[1] <= 20:
            raise RuntimeError("tau out of range")
        return np.asarray(p[0] * np.exp(-xx / p[1]), dtype=float)

    out = curve_fit(x, y, strict, [2 * sy, 3.0])
    assert out["exitFlag"] == 1
    assert_allclose(out["params"], [3 * sy, 2], rtol=0.05)


def test_the_exact_solve_does_not_leave_a_strict_models_domain() -> None:
    x = 1.7e9 + np.linspace(0, 100, 40)

    def strict(xx: Arr, p: Arr) -> Arr:
        if abs(p[0]) > 10:
            raise ValueError("slope out of range")
        return _line(xx, p)

    out = curve_fit(x, 20 * (x - 1.7e9), strict, [1.0, -1.7e9], calc_errors=False)
    assert abs(out["params"][0]) <= 10


@pytest.mark.parametrize("bad", [np.inf, np.nan])
@pytest.mark.parametrize("sy", [1e-9, 1.0, 1e200])
def test_a_start_that_is_not_a_number_is_not_reported_as_a_fit(bad: float, sy: float) -> None:
    x = np.linspace(0, 10, 40)
    y = sy * (2 * x + 1)
    with np.errstate(all="ignore"):
        free = curve_fit(x, y, _line, [bad, 1.0], max_iter=50)
        held = curve_fit(x, y, _line, [bad, 1.0], fixed=[True, False], max_iter=50)
    assert free["exitFlag"] == held["exitFlag"] == 0


AXES = {
    "ordinary": np.linspace(0.0, 10.0, 40),
    "years": np.arange(1990.0, 2027.0),
    "epoch": 1.7e9 + np.linspace(0.0, 86400.0, 40),
}


def _powers(x: Arr, p: Arr) -> Arr:
    return np.asarray(sum(p[k] * x**k for k in range(len(p))), dtype=float)


def _case(axis: str, degree: int, sy: float) -> tuple[Arr, Arr, Arr, Arr]:
    """``(x, u, y, w)``: a noisy polynomial in ``u = (x - mean) / half range``."""
    x = AXES[axis]
    u = (x - x.mean()) / (np.ptp(x) / 2)
    sigma = 0.02 * (1 + u**2)
    clean = _powers(u, np.array([1.0, 2.0, -3.0, 1.5, 0.7][: degree + 1]))
    return x, u, sy * (clean + sigma * _noise(x.size, degree)), (sy * sigma) ** -2


def _centred(u: Arr, y: Arr, w: Arr, degree: int) -> tuple[Arr, Arr]:
    """Weighted least squares in ``u``: the fitted values and their standard errors."""
    sw = np.sqrt(w)
    q, _ = np.linalg.qr(np.vander(u, degree + 1, increasing=True) * sw[:, None])
    fit = np.asarray(q @ (q.T @ (y * sw)) / sw)
    s2 = np.sum(w * (y - fit) ** 2) / (u.size - degree - 1)
    return fit, np.asarray(np.sqrt(np.sum(q**2, axis=1) * s2) / sw)


# Ordinary y on years keeps the simplex's answer where that is as good (0.00075 errors away
# at most): it is the one earlier versions gave.
@pytest.mark.parametrize(
    ("axis", "sy"), [("epoch", 1.0)] + [(a, s) for a in AXES for s in (1e-9, 1e9)])
@pytest.mark.parametrize("degree", [1, 2, 3, 4])
@pytest.mark.parametrize("start", [0.0, 1.0])
def test_a_polynomial_is_exact_in_any_units(
    axis: str, sy: float, degree: int, start: float
) -> None:
    x, u, y, w = _case(axis, degree, sy)
    fit, _ = _centred(u, y, w, degree)
    out = curve_fit(x, y, _powers, [start * sy] * (degree + 1), weights=w)
    assert out["exitFlag"] == 1
    assert np.max(np.abs(out["yFit"] - fit)) < 1e-11 * np.ptp(fit)
    # the variance factor and the covariance are the caller's too, not the solver's
    assert_allclose(out["chiSqRed"], np.sum(w * (y - fit) ** 2) / (x.size - degree - 1), rtol=1e-9)
    with np.errstate(all="ignore"):
        top = np.polyfit(u, y, degree, w=np.sqrt(w), cov=True)[1][0, 0] ** 0.5
    assert_allclose(out["errors"][degree], top / (np.ptp(x) / 2) ** degree, rtol=1e-6)
    assert_allclose(out["errors"], out["errorsHessian"], rtol=0)
    assert_allclose(out["errors"], np.sqrt(np.diag(out["covar"])), rtol=0)


@pytest.mark.parametrize("sy", [1e-9, 1e9])
def test_bounds_and_held_values_reach_the_exact_solve_in_the_callers_units(sy: float) -> None:
    x, u, y, _ = _case("years", 1, sy)
    slope, _ = np.polyfit(x - x.mean(), y, 1)
    for low, high in ((0.999 * slope, 1.001 * slope), (-np.inf, 1.001 * slope)):
        out = curve_fit(x, y, _powers, [0.0, slope], lower=[-np.inf, low], upper=[np.inf, high])
        assert_allclose(out["params"][1], slope, rtol=1e-9)
        assert low <= out["params"][1] <= high
    # the optimum is outside the box: the answer stays in it
    out = curve_fit(x, y, _powers, [0.0, 0.5 * slope], upper=[np.inf, 0.9 * slope])
    assert out["params"][1] <= 0.9 * slope
    held = curve_fit(x, y, _powers, [0.0, 1.1 * slope], fixed=[False, True])
    assert held["params"][1] == 1.1 * slope and np.isnan(held["errors"][1])
    want = np.mean(y - 1.1 * slope * x)
    assert abs(held["params"][0] - want) < 1e-6 * held["errors"][0]


@pytest.mark.parametrize("axis", AXES)
@pytest.mark.parametrize("sy", [1e-9, 1.0, 1e9])
@pytest.mark.parametrize("degree", [1, 2, 3, 4])
@pytest.mark.parametrize("held", [False, True])
def test_the_band_of_a_polynomial_is_right_or_blank_as_a_whole(
    axis: str, sy: float, degree: int, held: bool
) -> None:
    # A quartic on years cancels eight digits: the round-off of its terms passed for
    # curvature, a column was taken over too small a step, and the band was 60 000 too wide.
    x, u, y, w = _case(axis, degree, sy)
    top = sy * [1.0, 2.0, -3.0, 1.5, 0.7][degree] / (np.ptp(x) / 2) ** degree
    fixed = [held and k == degree for k in range(degree + 1)]
    start = [0.0] * degree + [top if held else 0.0]
    out = curve_fit(x, y, _powers, start, weights=w, fixed=fixed)
    grid = np.linspace(x[0], x[-1], 75)
    band = fit_bands(grid, _powers, out["params"], out["covar"], out["nPoints"], out["nFree"],
                     mse=out["MSE"])
    basis = degree - held
    q, r = np.linalg.qr(np.vander(u, basis + 1, increasing=True) * np.sqrt(w)[:, None])
    g = np.vander((grid - x.mean()) / (np.ptp(x) / 2), basis + 1, increasing=True)
    var = np.sum((g @ np.linalg.inv(r)) ** 2, axis=1) * out["chiSqRed"]
    t = stats.t.ppf(0.975, out["nPoints"] - out["nFree"])
    half, half_pi = band["ciHi"] - band["yFit"], band["piHi"] - band["yFit"]
    for got, want in ((half, var), (half_pi, var + out["MSE"])):
        assert np.isnan(got).all() or np.max(np.abs(got / (t * np.sqrt(want)) - 1)) < 1e-2
    assert np.isnan(half).all() == ("warnings" in band)
    if axis == "ordinary" or (axis == "years" and degree <= 2):
        assert np.isfinite(half).all()


def test_a_prediction_band_outlives_a_confidence_band_lost_to_round_off() -> None:
    u = np.linspace(0.0, 10.0, 40)
    x = 1e7 + u
    y = 1 + 2 * u + 0.1 * _noise(40, 3)
    out = curve_fit(x, y, _line, [1.0, 0.0])
    band = fit_bands(x, _line, out["params"], out["covar"], 40, 2, mse=out["MSE"])
    assert np.isnan(band["ciHi"]).all() and "round-off" in band["warnings"][0]
    lev = 1 / 40 + (u - 5) ** 2 / np.sum((u - 5) ** 2)
    want = stats.t.ppf(0.975, 38) * np.sqrt(out["MSE"] * (1 + lev))
    assert_allclose(band["piHi"] - band["yFit"], want, rtol=1e-3)
