"""Polynomials on offset x (years, timestamps): every site that fits one."""

from __future__ import annotations

import warnings

import numpy as np
import pytest

from quantized.calc import fit_poly_rescue
from quantized.calc.baseline import fit_region_background
from quantized.calc.fit_equation import equation_model
from quantized.calc.fit_models import evaluate
from quantized.calc.fit_quantile import quantile_fit
from quantized.calc.fit_robust import bisquare_irls
from quantized.calc.fit_stats import fit_bands
from quantized.calc.fitting import curve_fit
from quantized.calc.signal_corrections import detrend_channels
from quantized.calc.standard_curve import standard_curve
from quantized.calc.stats import lin_regress
from quantized.calc.stats_band import polynomial_confidence_band
from quantized.calc.surface_fit import surface_fit

OFFSETS = {
    "years": np.linspace(2000.0, 2010.0, 60),
    "stamp": 1.7e9 + np.linspace(-86400.0, 86400.0, 60),
}
OUTLIERS = [5, 17, 41]


def _u(x: np.ndarray) -> np.ndarray:
    return (x - x.mean()) / (np.ptp(x) / 2)


def _truth(x: np.ndarray, degree: int) -> np.ndarray:
    coeffs = [1.0, 2.0, -3.0, 1.5, 0.7, -0.9]
    return np.asarray(sum(coeffs[k] * _u(x) ** k for k in range(degree + 1)))


def _err(got: object, want: np.ndarray) -> float:
    return float(np.max(np.abs(np.asarray(got, float) - want)) / np.ptp(want))


def _scaled(result: dict, x: np.ndarray) -> np.ndarray:
    t = (x - result["xCenter"]) / result["xScale"]
    return np.asarray(np.polynomial.polynomial.polyval(t, result["coeffsScaled"]))


@pytest.mark.parametrize("case", OFFSETS)
@pytest.mark.parametrize("degree", [3, 5])
def test_robust_and_quantile(case: str, degree: int) -> None:
    x = OFFSETS[case]
    truth = _truth(x, degree)
    y = truth.copy()
    y[OUTLIERS] += 8.0
    clean = np.delete(np.arange(x.size), OUTLIERS)
    noisy = y + 1e-9 * np.random.default_rng(0).standard_normal(x.size)
    for result in (quantile_fit(x, y, 0.5, degree), bisquare_irls(x, noisy, degree)):
        assert _err(result["yFit"][clean], truth[clean]) < 1e-8
        assert _err(_scaled(result, x)[clean], truth[clean]) < 1e-8
        assert np.all(np.isfinite(result["errors"]))


@pytest.mark.parametrize("fit", [quantile_fit, bisquare_irls])
def test_robust_unchanged_on_well_conditioned_x(fit) -> None:  # type: ignore[no-untyped-def]
    x = np.linspace(-1.0, 1.0, 40)
    y = 1 + 2 * x - x**2 + 0.05 * np.random.default_rng(3).standard_normal(x.size)
    result = fit(x, y, degree=2)
    direct = np.polynomial.polynomial.polyval(x, result["coefficients"])
    np.testing.assert_allclose(result["yFit"], direct, rtol=0, atol=1e-12)


@pytest.mark.parametrize("case", OFFSETS)
@pytest.mark.parametrize("degree", [3, 5])
def test_region_background_and_detrend(case: str, degree: int) -> None:
    x = OFFSETS[case]
    y = _truth(x, degree)
    out = fit_region_background(x, y, x.min(), x.max(), order=degree)
    assert _err(out["background"], y) < 1e-10
    values = y[:, None].copy()
    detrend_channels(x, values, [0], ["a"], degree, has_y_errors=False)
    assert np.max(np.abs(values)) / np.ptp(y) < 1e-10


@pytest.mark.parametrize("case", OFFSETS)
@pytest.mark.parametrize(
    "name,degree", [("Quadratic", 2), ("Cubic", 3), ("Parabola", 2), ("Cubic (Origin)", 3)]
)
def test_curve_fit_polynomial_models(case: str, name: str, degree: int) -> None:
    x = OFFSETS[case]
    y = _truth(x, degree)
    result = curve_fit(x, y, lambda a, p: evaluate(name, a, p), [0.0] * (degree + 1))
    assert _err(result["yFit"], y) < 1e-10
    assert result["exitFlag"] == 1
    rebuilt = _err(evaluate(name, x, result["params"]), y)
    if rebuilt > 1e-6:  # then the response says so and carries a form that works
        assert _err(_scaled(result, x), y) < 1e-10
        assert "powers-of-x" in result["warnings"][-1]
    else:
        assert "coeffsScaled" not in result


def test_curve_fit_leaves_a_good_simplex_answer_alone() -> None:
    x = np.linspace(0.0, 1.0, 30)
    y = 1 + 2 * x - 3 * x**2 + 0.01 * np.sin(40 * x)
    result = curve_fit(x, y, lambda a, p: evaluate("Parabola", a, p), [1.0, 1.0, 1.0])
    exact = np.polynomial.polynomial.polyfit(x, y, 2)
    np.testing.assert_allclose(result["params"], exact, rtol=1e-6)
    assert not np.array_equal(result["params"], exact)  # still the simplex's own


@pytest.mark.parametrize("case", OFFSETS)
def test_band_is_blank_rather_than_wrong(case: str) -> None:
    x = OFFSETS[case]
    y = _truth(x, 3) + 0.1 * np.random.default_rng(1).standard_normal(x.size)
    fcn = lambda a, p: evaluate("Cubic (Origin)", a, p)  # noqa: E731
    fit = curve_fit(x, y, fcn, [0.0] * 4)
    band = fit_bands(x, fcn, fit["params"], fit["covar"], x.size, 4)
    half = band["ciHi"] - band["yFit"]
    design = np.vander(_u(x), 4, increasing=True)
    lev = np.sum((design @ np.linalg.inv(design.T @ design)) * design, axis=1)
    want = 2.0032 * np.sqrt(np.sum(fit["residuals"] ** 2) / 56 * lev)
    ok = np.isfinite(half)
    np.testing.assert_allclose(half[ok], want[ok], rtol=0.02)


@pytest.mark.parametrize("case", OFFSETS)
@pytest.mark.parametrize("model", ["linear", "quadratic"])
def test_standard_curve_inversion(case: str, model: str) -> None:
    x = OFFSETS[case]
    u = _u(x)
    y = 1 + 2 * u if model == "linear" else 1 + 4 * u + u**2  # monotonic in range
    out = standard_curve(x, y, [float(y[20])], model=model)
    assert abs(out["unknowns"][0]["x"] - x[20]) / np.ptp(x) < 1e-10


@pytest.mark.parametrize("case", OFFSETS)
@pytest.mark.parametrize("name", ["Plane", "Paraboloid", "Polynomial 2D"])
@pytest.mark.parametrize("linear", [True, False])
def test_surface_linear_models(case: str, name: str, linear: bool) -> None:
    axis = OFFSETS[case][::6]
    x, y = np.repeat(axis, axis.size), np.tile(axis, axis.size)
    u, v = _u(x), _u(y)
    z = 1 + 2 * u - 3 * v
    if name != "Plane":
        z = z + u * u + 0.5 * u * v - v * v
    out = surface_fit(x, y, z, name, linear=linear)
    assert _err(out["z_fit"], z) < 1e-7


def _clustered(far: float) -> tuple[np.ndarray, np.ndarray]:
    """200 points in one second and one stray point ``far`` seconds later."""
    x = np.r_[np.linspace(0.0, 1.0, 200), far]
    noise = 0.0176 * np.random.default_rng(0).standard_normal(x.size)
    return x, np.sin(3 * np.clip(x, 0.0, 1.0)) + noise


@pytest.mark.parametrize("far", [1e3, 1e4, 1e6, 1e7])
@pytest.mark.parametrize("degree", [3, 4, 5])
def test_clustered_x_with_a_far_point_still_fits(far: float, degree: int) -> None:
    x, y = _clustered(far)
    scale = x / far  # what np.polyfit reaches in any basis
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        reference = np.polyval(np.polyfit(scale, y, degree), scale)
    limit = 1.05 * max(np.std(y - reference), 0.0176)
    values = y[:, None].copy()
    detrend_channels(x, values, [0], ["a"], degree, has_y_errors=False)
    background = fit_region_background(x, y, x.min(), x.max(), order=degree)["background"]
    regressed = lin_regress(x, y, order=degree)
    band = polynomial_confidence_band(x, y, x, order=degree)
    for residual in (values[:, 0], y - background, regressed["residuals"], y - band["yFit"]):
        assert np.std(residual[:200]) <= limit


def test_reduced_rank_fit_says_so_and_has_no_errors() -> None:
    x, y = _clustered(1e7)
    regressed = lin_regress(x, y, order=5)
    assert "reduced-rank" in regressed["warnings"][0]
    assert np.all(np.isnan(regressed["se"]))
    assert np.isnan(regressed["fStat"]) and np.isnan(regressed["fPvalue"])
    band = polynomial_confidence_band(x, y, x, order=5)
    assert np.all(np.isnan(band["ciHi"])) and band["warnings"]
    assert fit_region_background(x, y, 0.0, 1e7, order=5)["warnings"]
    ok = lin_regress(x[:200], y[:200], order=3)
    assert "warnings" not in ok and np.all(np.isfinite(ok["se"]))


def test_region_background_with_repeated_x_fits() -> None:
    x = np.repeat([1.0, 2.0], 5)
    out = fit_region_background(x, 3 * x, 0.0, 3.0, order=2)
    np.testing.assert_allclose(out["background"], 3 * x)
    assert out["warnings"]


@pytest.mark.parametrize("held", [0, 3])
def test_held_parameter_has_no_error_on_the_exact_solve(held: int) -> None:
    x = np.linspace(2000.0, 2010.0, 41)
    y = _truth(x, 3) + 0.01 * np.sin(x * 7)
    fcn = lambda a, p: p[0] + p[1] * a + p[2] * a**2 + p[3] * a**3  # noqa: E731
    start = [0.0 if k == held == 3 else 1.0 for k in range(4)]
    result = curve_fit(x, y, fcn, start, fixed=[k == held for k in range(4)])
    for key in ("errors", "errorsJtj", "errorsHessian"):
        assert np.isnan(result[key][held]), key
        assert np.all(np.isfinite(np.delete(result[key], held))), key


@pytest.mark.parametrize("covariance", ["jtj", "hessian"])
def test_linear_model_on_timestamps_matches_a_scaled_reference(covariance: str) -> None:
    t = 1.7e9 + np.linspace(0.0, 86400.0, 41)
    s = t - t.mean()
    y = 3.0 + 4e-5 * s + 0.03 * np.random.default_rng(0).standard_normal(t.size)
    (m, c), cov = np.polyfit(s, y, 1, cov=True)
    fcn = lambda a, p: evaluate("Linear", a, p)  # noqa: E731
    result = curve_fit(t, y, fcn, [1.0, 0.0], covariance=covariance)
    np.testing.assert_allclose(result["params"], [m, c - m * t.mean()], rtol=1e-6)
    want = [np.sqrt(cov[0, 0]), np.sqrt(cov[1, 1] + t.mean() ** 2 * cov[0, 0])]
    np.testing.assert_allclose(result["errors"], want, rtol=1e-6)
    np.testing.assert_allclose(result["yFit"], c + m * s, rtol=1e-9)
    assert result["exitFlag"] == 1 and not result["warnings"]


@pytest.mark.parametrize(
    "equation", ["abs(a)*x + b", "sqrt(a^2)*x + b", "if(a>0, a, 0)*x + b", "max(a,-1)*x + b"]
)
def test_a_non_polynomial_equation_keeps_its_own_fit(equation: str) -> None:
    """Falling data these cannot draw: the reported fit must be the model's own."""
    x = np.linspace(0.0, 10.0, 50)
    y = -2 * x + 3 + 0.1 * np.random.default_rng(0).standard_normal(x.size)
    model, _ = equation_model(equation)
    result = curve_fit(x, y, model, [1.0, 1.0])
    np.testing.assert_allclose(result["yFit"], model(x, result["params"]), rtol=1e-9, atol=1e-9)
    assert not any("powers-of-x" in w for w in result["warnings"])


@pytest.mark.parametrize("degree", [2, 3])
def test_held_top_coefficient_on_timestamps(degree: int) -> None:
    """The curvature held at its true value: the other terms must still fit."""
    half = 1800.0
    x = 1.7e9 + np.linspace(-half, half, 41)
    y = _truth(x, degree) + 0.1 * np.random.default_rng(1).standard_normal(x.size)
    top = [1.0, 2.0, -3.0, 1.5][degree] / half**degree
    fcn = lambda a, p: sum(p[k] * a**k for k in range(degree + 1))  # noqa: E731
    fixed = [k == degree for k in range(degree + 1)]
    result = curve_fit(x, y, fcn, [1.0] * degree + [top], fixed=fixed)
    u = _u(x)
    low = y - [1.0, 2.0, -3.0, 1.5][degree] * u**degree
    free_u = np.vander(u, degree, increasing=True)
    # the held power of x also carries lower terms in u, which the free ones absorb
    best = low - free_u @ np.linalg.lstsq(free_u, low, rcond=None)[0]
    assert np.sum(result["residuals"] ** 2) == pytest.approx(np.sum(best**2), rel=1e-4)
    assert result["exitFlag"] == 1
    assert result["params"][degree] == top
    assert _err(_scaled(result, x), result["yFit"]) < 1e-9


def test_surface_says_when_its_parameters_cannot_rebuild_it() -> None:
    axis = np.linspace(-1.0, 1.0, 8)
    u, v = np.repeat(axis, 8), np.tile(axis, 8)
    x, y = 2000.0 + u, 1.7e9 + 60.0 * v
    z = 1 + 2 * u - 3 * v + u * u + 0.5 * u * v - v * v
    out = surface_fit(x, y, z, "Paraboloid", linear=True)
    assert "cannot rebuild" in out["warnings"][0]
    s = (x - out["xCenter"]) / out["xScale"]
    t = (y - out["yCenter"]) / out["yScale"]
    a, b, c, d, e, f = out["coeffsScaled"]
    centred = a * s**2 + b * t**2 + c * s * t + d * s + e * t + f
    assert _err(centred, out["z_fit"]) < 1e-9
    assert "warnings" not in surface_fit(u, v, z, "Paraboloid", linear=True)


def test_band_is_never_drawn_with_holes() -> None:
    x = np.linspace(1e7, 1e7 + 10.0, 40)
    y = 1 + 2 * (x - 1e7) + 0.1 * np.random.default_rng(3).standard_normal(x.size)
    fcn = lambda a, p: evaluate("Linear", a, p)  # noqa: E731
    fit = curve_fit(x, y, fcn, [1.0, 0.0])
    band = fit_bands(x, fcn, fit["params"], fit["covar"], x.size, 2)
    blank = np.isnan(band["ciHi"])
    assert blank.all() and "round-off" in band["warnings"][0]
    near = fit_bands(x - 1e7, fcn, [2.0, 1.0], np.eye(2) * 1e-4, x.size, 2)
    assert np.all(np.isfinite(near["ciHi"])) and "warnings" not in near


def test_unshifted_centred_form_keeps_the_held_term(monkeypatch: pytest.MonkeyPatch) -> None:
    """A held intercept rules the shift out; the form given must still hold it."""
    monkeypatch.setattr(fit_poly_rescue, "_REPRODUCES", -1.0)  # force the form
    x = np.linspace(2000.0, 2010.0, 41)
    y = 5 + 2 * x - 1e-3 * x**2 + 0.01 * np.sin(x * 7)
    fcn = lambda a, p: p[0] + p[1] * a + p[2] * a**2  # noqa: E731
    n = x.size
    found = fit_poly_rescue.solve_polynomial_model(
        fcn, x, y, np.ones(n), np.array([5.0, 0.0, 0.0]), np.array([True, False, False]),
        np.full(3, -np.inf), np.full(3, np.inf), lambda: True,
    )  # fmt: skip
    assert found is not None and found.scaled is not None
    centre, half, coeffs = found.scaled
    form = {"xCenter": centre, "xScale": half, "coeffsScaled": coeffs}
    np.testing.assert_allclose(_scaled(form, x), found.y_fit, rtol=1e-9)
