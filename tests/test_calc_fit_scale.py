"""The fitters on data far from unit magnitude: parameters, errors, R² and bands.

The oracle throughout is scipy ``curve_fit`` on the SAME problem rescaled to
order 1, mapped back: a least-squares answer does not depend on the units.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray
from scipy import stats
from scipy.optimize import curve_fit as scipy_fit
from scipy.stats import exponnorm

from quantized.calc.fit_equation import EquationSyntaxError, equation_model, parse_equation
from quantized.calc.fit_models import evaluate
from quantized.calc.fit_models_ode import ode_fit
from quantized.calc.fit_simplex import nudge_inside
from quantized.calc.fit_stats import fit_bands, fit_compare, residual_diagnostics
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit
from quantized.calc.surface_fit import surface_fit

Arr = NDArray[np.float64]


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def _decay(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


def _peak(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2 * p[2] ** 2)) + p[3], dtype=float)


Model = Callable[[Arr, Arr], Arr]


def _reference(
    fcn: Model, x: Arr, y: Arr, truth: list[float], sx: float, scale: Arr, sy: float
) -> tuple[Arr, Arr]:
    def unit(xx: Arr, *q: float) -> Arr:
        return fcn(xx * sx, np.asarray(q) * scale) / sy

    q, cov = scipy_fit(unit, x, y / sy, p0=truth)
    return np.asarray(q * scale), np.asarray(np.sqrt(np.diag(cov)) * scale)


def _check(out: dict[str, Any], ref: Arr, se: Arr) -> None:
    assert out["exitFlag"] == 1, out["warnings"]
    assert np.max(np.abs(out["params"] - ref) / se) < 0.05
    assert_allclose(out["errors"], se, rtol=0.02)


@pytest.mark.parametrize("sy", [1e-12, 1e-9, 1e12])
def test_line_in_tiny_or_huge_units(sy: float) -> None:
    x = np.linspace(0, 1, 60)
    y = sy * (2 * x + 1 + 0.02 * np.random.default_rng(3).standard_normal(60))
    scale = np.array([sy, sy])
    ref, se = _reference(_line, x, y, [2, 1], 1.0, scale, sy)
    _check(curve_fit(x, y, _line, list(np.array([1, 0.5]) * sy)), ref, se)
    g = global_curve_fit([(x, y)], _line, ["m", "b"], None, init_guess=[[sy, 0.5 * sy]])
    assert np.max(np.abs(np.asarray(g["params"][0]) - ref) / se) < 0.05
    assert_allclose(g["errors"][0], se, rtol=0.02)


@pytest.mark.parametrize(("sy", "sx"), [(1e-12, 1e-9), (1e-6, 1e6), (1e12, 1e-9)])
def test_peak_in_mixed_units(sy: float, sx: float) -> None:
    x = np.linspace(-5, 5, 80)
    scale = np.array([sy, sx, sx, sy])
    truth = [4, 0.3, 0.8, 1]
    y = _peak(x * sx, np.asarray(truth) * scale)
    y = y + 0.02 * sy * np.random.default_rng(3).standard_normal(80)
    ref, se = _reference(_peak, x, y, truth, sx, scale, sy)
    start = list(np.array([3, 0.1, 1.2, 0.5]) * scale)
    _check(curve_fit(x * sx, y, _peak, start, lower=[-np.inf, -np.inf, 0, -np.inf]), ref, se)


def test_zero_start_offset_on_large_data() -> None:
    x = np.linspace(0, 5, 60)
    sy = 1e6
    scale = np.array([sy, 1.0, sy])
    truth = [3, 1.2, 0.5]
    y = _decay(x, np.asarray(truth) * scale)
    y = y + 0.02 * sy * np.random.default_rng(2).standard_normal(60)
    ref, se = _reference(_decay, x, y, truth, 1.0, scale, sy)
    _check(curve_fit(x, y, _decay, [2 * sy, 2.0, 0.0], lower=[-np.inf, 0, -np.inf]), ref, se)


def test_a_tiny_start_above_a_zero_bound_is_not_nudged_away() -> None:
    # A 2e-9 s time constant is a value, not "on the bound": it used to be moved
    # to 1e-3, where the model is flat. A start ON the bound is still moved in.
    lo, hi = np.zeros(3), np.array([np.inf, np.inf, 1.0])
    out = nudge_inside(np.array([2e-9, 0.0, 1e-9]), lo, hi, [0, 1, 2])
    assert_allclose(out, [2e-9, 1e-3, 1e-9], rtol=1e-12)


@pytest.mark.parametrize(("offset", "amp"), [(1e6, 20.0), (1e8, 200.0)])
def test_errors_of_a_peak_on_a_large_baseline(offset: float, amp: float) -> None:
    x = np.linspace(-5, 5, 80)
    y = _peak(x, np.array([amp, 0.3, 0.8, offset]))
    y = y + np.random.default_rng(3).standard_normal(80)

    def shifted(xx: Arr, a: float, m: float, s: float, c: float) -> Arr:
        return np.asarray(_peak(xx, np.array([a, m, s, c])), dtype=float)

    _, cov = scipy_fit(shifted, x, y - offset, p0=[amp, 0.3, 0.8, 0])
    out = curve_fit(x, y, _peak, [0.8 * amp, 0.1, 1, offset])
    assert_allclose(out["errors"], np.sqrt(np.diag(cov)), rtol=0.02)


def test_errors_of_a_narrow_line_at_a_large_position() -> None:
    x = 5e9 + np.linspace(-5e3, 5e3, 80)
    y = _peak(x, np.array([20, 5e9 + 200, 1e3, 0]))
    y = y + 0.5 * np.random.default_rng(3).standard_normal(80)
    out = curve_fit(x, y, _peak, [18, 5e9, 1.2e3, 0])
    _, cov = scipy_fit(
        lambda xx, a, m, s, c: _peak(xx, np.array([a, m, s, c])), x - 5e9, y, p0=[20, 200, 1e3, 0]
    )
    assert_allclose(out["errors"], np.sqrt(np.diag(cov)), rtol=0.02)


def test_r2_and_statistics_of_small_magnitude_data() -> None:
    x = np.linspace(0, 1, 50)
    s = 1e-10
    y = s * (2 * x + 1 + 0.05 * np.random.default_rng(1).standard_normal(50))
    out = curve_fit(x, y, _line, [s, s])
    res = out["residuals"]
    r2 = 1 - np.sum(res**2) / np.sum((y - y.mean()) ** 2)
    assert_allclose(out["R2"], r2, rtol=1e-9)
    assert_allclose(global_curve_fit([(x, y)], _line, ["m", "b"], None,
                                     init_guess=[[s, s]])["R2"][0], r2, rtol=1e-6)
    cmp = fit_compare(y, res, 2)
    assert_allclose(cmp["R2"], r2, rtol=1e-9)
    assert_allclose(cmp["aic"], out["AIC"], rtol=1e-9)
    assert_allclose(residual_diagnostics(res * 1e-8)["skewness"], stats.skew(res), rtol=1e-9)


def test_fit_compare_is_weighted_like_the_fit() -> None:
    x = np.linspace(0, 5, 30)
    rng = np.random.default_rng(4)
    dy = 0.1 + 0.2 * x
    y = 2 * x + 1 + dy * rng.standard_normal(30)
    w = 1 / dy**2
    line = curve_fit(x, y, _line, [1, 0], weights=w)
    flat = y - np.sum(w * y) / np.sum(w)
    cmp = fit_compare(y, line["residuals"], 2, resid_ref=flat, n_params_ref=1, weights=w)
    assert_allclose(cmp["R2"], line["R2"], rtol=1e-12)
    chi, ref = np.sum(w * line["residuals"] ** 2), np.sum(w * flat**2)
    f_stat = (ref - chi) / (chi / 28)
    assert_allclose(cmp["fStat"], f_stat, rtol=1e-12)
    assert_allclose(cmp["fPvalue"], stats.f.sf(f_stat, 1, 28), rtol=1e-9)


@pytest.mark.parametrize("sx", [1e-12, 1e-9, 1e6])
def test_bands_follow_the_delta_method_at_any_parameter_scale(sx: float) -> None:
    x = np.linspace(0, 5, 40) * sx
    y = _decay(x, np.array([3, 1.2 * sx, 0.5]))
    y = y + 0.02 * np.random.default_rng(2).standard_normal(40)
    out = curve_fit(x, y, _decay, [2, 2 * sx, 0])
    band = fit_bands(x, _decay, out["params"], out["covar"], 40, 3, mse=out["MSE"])
    a, tau, _ = out["params"]
    jac = np.array(
        [np.exp(-x / tau), a * np.exp(-x / tau) * x / tau**2, np.ones(40)]
    ).T
    var = np.sum((jac @ out["covar"]) * jac, axis=1)
    half = stats.t.ppf(0.975, 37) * np.sqrt(var)
    assert_allclose(band["ciHi"] - band["yFit"], half, rtol=1e-6)


@pytest.mark.parametrize("sy", [1e-12, 1e-7])
def test_ode_fit_of_a_tiny_signal(sy: float) -> None:
    t = np.linspace(0, 10, 40)
    y = 3 * np.exp(-0.5 * t) + 0.02 * np.random.default_rng(0).standard_normal(40)

    def decay(tt: Arr, k: float, y0: float) -> Arr:
        return np.asarray(y0 * np.exp(-k * tt), dtype=float)

    q, cov = scipy_fit(decay, t, y, p0=[0.3, 2])
    out = ode_fit(t, sy * y, "first_order")
    units = np.array([1.0, sy])
    assert_allclose(out["params"] / units, q, rtol=1e-4)
    assert_allclose(out["errors"] / units, np.sqrt(np.diag(cov)), rtol=1e-3)


@pytest.mark.parametrize(("w", "t0"), [(1.0, 5.0), (5.0, 0.5), (2.0, 2.0)])
def test_gaussmod_is_finite_far_from_the_peak(w: float, t0: float) -> None:
    x = np.linspace(-50, 200, 101)
    ref = exponnorm.pdf(x, t0 / w, loc=10, scale=w)
    assert_allclose(evaluate("GaussMod", x, [0, 1, 10, w, t0]), ref, atol=1e-12 * ref.max())


def test_equation_of_literals_is_never_complex_or_a_crash() -> None:
    pole, _ = parse_equation("a + 1/0")
    powers, _ = parse_equation("a*x^(1/3) + (-8)^2 + (-2)^x")
    with np.errstate(all="ignore"):
        assert np.all(np.isinf(pole([1.0], [1.0])))
        assert_allclose(powers([1.0, 8.0], [1.0]), [63.0, 322.0])


@pytest.mark.parametrize(
    ("text", "term"),
    [
        ("a*x + (-8)^(1/3)", "(-8)^(1/3)"),
        ("y = a*x + b + 0*(-8)^(1/3)", "(-8)^(1/3)"),
        ("a*x+b+(-1)^0.5", "(-1)^0.5"),
        ("a*x+(0-2)^1.5", "(0-2)^1.5"),
    ],
)
def test_a_constant_negative_base_to_a_fraction_is_refused_by_name(text: str, term: str) -> None:
    with pytest.raises(EquationSyntaxError) as info:
        equation_model(text)
    assert f'"{term}"' in str(info.value) and "no real value" in str(info.value)
    assert text[info.value.start : info.value.end] == term


def test_surface_fit_moves_a_parameter_started_mid_bounds() -> None:
    # A start a rounding error off the middle of its box maps to ~1e-16 in the
    # logit space: 5 % of that is no step, and x0 / y0 stayed at 5 with exit 1.
    x, y = (a.ravel() for a in np.meshgrid(np.linspace(0, 10, 15), np.linspace(0, 10, 15)))
    z = 5 * np.exp(-((x - 6) ** 2 / 4.5 + (y - 4) ** 2 / 8)) + 1
    z = z + 0.01 * np.random.default_rng(0).standard_normal(x.size)
    mid = 5 + 1e-15
    out = surface_fit(x, y, z, "2D Gaussian", p0=[4, mid, 1, mid, 1, 0],
                      lower=[0, 0, 0.1, 0, 0.1, -10], upper=[20, 10, 10, 10, 10, 10])
    assert_allclose(out["params"], [5, 6, 1.5, 4, 2, 1], rtol=0.01)
