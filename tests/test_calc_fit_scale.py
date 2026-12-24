"""Fit statistics, ODE, GaussMod, equation and surface fits on awkward magnitudes.

The oracle for the ODE fit is scipy ``curve_fit`` on the same data rescaled to
order 1: a least-squares answer does not depend on the units.
"""

from __future__ import annotations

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
from quantized.calc.fit_stats import fit_compare, residual_diagnostics
from quantized.calc.fitting import curve_fit
from quantized.calc.surface_fit import surface_fit

Arr = NDArray[np.float64]


def test_statistics_of_small_magnitude_data() -> None:
    x = np.linspace(0, 1, 50)
    s = 1e-10
    y = s * (2 * x + 1 + 0.05 * np.random.default_rng(1).standard_normal(50))
    res = y - np.polyval(np.polyfit(x, y, 1), x)
    cmp = fit_compare(y, res, 2)
    assert_allclose(cmp["R2"], 1 - np.sum(res**2) / np.sum((y - y.mean()) ** 2), rtol=1e-9)
    assert np.isfinite(cmp["aic"])
    assert_allclose(residual_diagnostics(res * 1e-8)["skewness"], stats.skew(res), rtol=1e-9)


def test_fit_compare_is_weighted_like_the_fit() -> None:
    x = np.linspace(0, 5, 30)
    rng = np.random.default_rng(4)
    dy = 0.1 + 0.2 * x
    y = 2 * x + 1 + dy * rng.standard_normal(30)
    w = 1 / dy**2
    res = y - np.polyval(np.polyfit(x, y, 1, w=1 / dy), x)
    flat = y - np.sum(w * y) / np.sum(w)
    cmp = fit_compare(y, res, 2, resid_ref=flat, n_params_ref=1, weights=w)

    def model(xx: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * xx + p[1], dtype=float)

    # The panel's R2 / AIC are the fit's own (ordinary-scale data; BUG-047).
    line = curve_fit(x, y, model, [1, 0], weights=w)
    own = fit_compare(y, line["residuals"], 2, weights=w)
    assert_allclose(own["R2"], line["R2"], rtol=1e-12)
    assert_allclose(own["aic"], line["AIC"], rtol=1e-12)
    chi, ref = np.sum(w * res**2), np.sum(w * flat**2)
    assert_allclose(cmp["R2"], 1 - chi / ref, rtol=1e-12)
    f_stat = (ref - chi) / (chi / 28)
    assert_allclose(cmp["fStat"], f_stat, rtol=1e-12)
    assert_allclose(cmp["fPvalue"], stats.f.sf(f_stat, 1, 28), rtol=1e-9)


@pytest.mark.parametrize("sy", [1e-12, 1e-7, 1e14])
def test_ode_fit_of_a_tiny_or_huge_signal(sy: float) -> None:
    t = np.linspace(0, 10, 40)
    y = 3 * np.exp(-0.5 * t) + 0.02 * np.random.default_rng(0).standard_normal(40)

    def decay(tt: Arr, k: float, y0: float) -> Arr:
        return np.asarray(y0 * np.exp(-k * tt), dtype=float)

    q, cov = scipy_fit(decay, t, y, p0=[0.3, 2])
    out = ode_fit(t, sy * y, "first_order")
    units = np.array([1.0, sy])
    assert_allclose(out["params"] / units, q, rtol=1e-4)
    assert_allclose(out["errors"] / units, np.sqrt(np.diag(cov)), rtol=1e-3)


@pytest.mark.parametrize("sy", [1e-12, 1e-9, 1e14])
def test_ode_logistic_fit_does_not_depend_on_the_signal_scale(sy: float) -> None:
    # K and y0 enter non-linearly: an absolute finite-difference step stopped
    # short at 1e-12 and mis-stated the errors at 1e-9.
    t = np.linspace(0, 10, 40)
    y = 10 / (1 + 9 * np.exp(-0.8 * t)) + 0.05 * np.random.default_rng(4).standard_normal(40)
    ref, out = ode_fit(t, y, "logistic"), ode_fit(t, sy * y, "logistic")
    units = np.array([1.0, sy, sy])
    assert_allclose(out["params"] / units, ref["params"], rtol=1e-4)
    assert_allclose(out["errors"] / units, ref["errors"], rtol=1e-3)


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


@pytest.mark.parametrize("p0", [[4, 5.5e-6, 1.2e-6, 4.5e-6, 1.8e-6, 0.5], None])
def test_surface_fit_in_si_units_with_zero_lower_bounds(p0: list[float] | None) -> None:
    x, y = (a.ravel() for a in np.meshgrid(*[np.linspace(0, 10, 15) * 1e-6] * 2))
    z = 5 * np.exp(-((x - 6e-6) ** 2 / 4.5e-12 + (y - 4e-6) ** 2 / 8e-12)) + 1
    z = z + 0.01 * np.random.default_rng(0).standard_normal(x.size)
    out = surface_fit(x, y, z, "2D Gaussian", p0=p0, lower=[0, 0, 0, 0, 0, -10])
    assert_allclose(out["params"], [5, 6e-6, 1.5e-6, 4e-6, 2e-6, 1], rtol=0.01)
    assert out["r2"] > 0.999


@pytest.mark.parametrize("s", [1e-6, 1.0])
def test_surface_fit_moves_a_parameter_started_on_its_bound(s: float) -> None:
    x, y = (a.ravel() for a in np.meshgrid(*[np.linspace(0, 10, 15) * s] * 2))
    z = 5 * np.exp(-((x - 6 * s) ** 2 / (4.5 * s * s) + (y - 4 * s) ** 2 / (8 * s * s))) + 1
    out = surface_fit(x, y, z, "2D Gaussian", p0=[4, 10 * s, 1.2 * s, 4.5 * s, 1.8 * s, 0.5],
                      lower=[0, 0, 0.1 * s, 0, 0.1 * s, -10], upper=[20, 10 * s, 1e4, 1e4, 1e4, 10])
    assert_allclose(out["params"], np.array([5, 6 * s, 1.5 * s, 4 * s, 2 * s, 1]), rtol=0.01)
