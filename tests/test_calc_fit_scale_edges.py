"""Edges of the scaled fit engine found in review (BUG-047): what may not hang, raise,
or report a made-up number. The design is docs/fit_scaling_design.md."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray

from _frozen_fit_engine import fit_stats as frozen_stats
from _frozen_fit_engine.fitting import curve_fit as old_curve_fit
from quantized.calc import global_curve_fit
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_difference import (
    careful_jacobian,
    step_rules,
    whitened_hessian_covariance,
)
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_scaling import Units, solver_units
from quantized.calc.fit_stats import fit_bands
from quantized.calc.fitting import curve_fit

Arr = NDArray[np.float64]
FINE = np.arange(20, 80, 0.05)  # finely spaced: the curvature check is armed


def _noise(n: int, seed: int = 0) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


def _gauss(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2 * p[2] ** 2)), dtype=float)


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def test_a_nan_parameter_ends_the_step_search() -> None:
    # Equal bounds make the logit NaN; the search for a narrower step never ended.
    calls = [0]

    def counted(x: Arr, p: Arr) -> Arr:
        calls[0] += 1
        assert calls[0] < 5000, "the step search does not end"
        return _gauss(x, p)

    y = _gauss(FINE, np.array([100, 44, 0.3])) + _noise(FINE.size)
    out = curve_fit(FINE, y, counted, [80, 44.1, 0.3], lower=[0, 0, 0.3], upper=[1e4, 90, 0.3])
    assert out["exitFlag"] == 0 and np.isnan(out["params"][2])


def test_a_model_that_raises_outside_its_domain_far_from_zero() -> None:
    u = np.linspace(0, 1000, 50)

    def strict(x: Arr, p: Arr) -> Arr:
        if p[1] <= 0 or p[1] > 2:
            raise ValueError("outside the domain")
        return np.asarray(p[0] * (x - 1.7e9) / 1000 + p[1], dtype=float)

    y = 2 * u / 1000 + 1.9 + 0.02 * _noise(50)
    out, old = (f(1.7e9 + u, y, strict, [1.5, 1.5]) for f in (curve_fit, old_curve_fit))
    assert np.array_equal(out["params"], old["params"])
    assert_allclose(out["errors"], old["errors"], rtol=1e-5)


def test_a_band_at_the_edge_of_a_strict_model() -> None:
    def strict(x: Arr, p: Arr) -> Arr:
        if not 0 <= p[3] <= 1:
            raise ValueError("eta must be in [0, 1]")
        u = (x - p[1]) / p[2]
        return np.asarray(p[0] * (p[3] / (1 + u**2) + (1 - p[3]) * np.exp(-(u**2))), dtype=float)

    grid, cov = np.linspace(1549, 1551, 4000), np.diag([1e-2, 1e-6, 1e-6, 1e-4])
    p = [20, 1550, 0.05, 1.8e-14]
    new, old = (f(grid, strict, p, cov, 80, 4) for f in (fit_bands, frozen_stats.fit_bands))
    assert_allclose(new["ciHi"], old["ciHi"], rtol=1e-3)  # the position column is refined


def test_a_model_that_changes_its_parameters_does_not_change_the_start() -> None:
    def rude(x: Arr, p: Arr) -> Arr:
        p *= 1e-3
        return np.asarray(p[0] * np.exp(-x / p[1]), dtype=float)

    x = np.linspace(0, 1, 50)
    y = 2e-6 * np.exp(-x / 0.3) * (1 + 0.02 * _noise(50))
    out = curve_fit(x, y, rude, [1.5e-3, 300], fixed=[False, True])
    assert out["R2"] > 0.99 and out["exitFlag"] == 1


def test_hessian_errors_of_a_wave_far_from_zero() -> None:
    # Frequency and phase are nearly dependent there.
    shift = 1e5
    u = np.linspace(0, 10, 120)

    def wave(x: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.sin(2 * np.pi * p[1] * x + p[2]) + p[3], dtype=float)

    y = wave(u, np.array([2, 0.3, 1, 5])) + 0.05 * _noise(120)
    ref = curve_fit(u, y, wave, [2, 0.3, 1, 5], covariance="hessian")
    phase = np.mod(1 - 2 * np.pi * 0.3 * shift, 2 * np.pi)
    out = curve_fit(u + shift, y, wave, [2, 0.3, phase, 5], covariance="hessian")
    assert_allclose(out["params"][1], ref["params"][1], atol=0.05 * ref["errors"][1])
    assert_allclose(out["errors"][[0, 1, 3]], ref["errors"][[0, 1, 3]], rtol=0.03)
    assert_allclose(out["errors"][2], 2 * np.pi * shift * ref["errors"][1], rtol=0.03)


def test_inseparable_parameters_far_from_zero_have_no_errors() -> None:
    # A position written as a sum: the difference error of the two columns must not
    # pass for a difference between them.
    u = np.linspace(0, 1000, 80)

    def split(x: Arr, p: Arr) -> Arr:
        return _gauss(x, np.array([5.0, p[0] + p[1], p[2]]))

    y = _gauss(u, np.array([5, 510, 120])) + 0.02 * _noise(80)
    out = curve_fit(1.7e9 + u, y, split, [1.7e9 + 400, 100, 125])
    assert np.isnan(out["errors"]).all() and out["covar"] is None


def test_a_unit_keeps_the_tolerance_above_the_float_spacing_of_the_start() -> None:
    # A signal of 1e6 on an offset of 1e14: in units of the signal the offset is 1e8, and
    # xatol = 1e-10 is far below its float spacing there.
    x = np.linspace(0, 10, 60)
    y = 1e14 + 1e6 * _line(x, np.array([2, 1]))
    box = np.full(2, np.inf)
    unit = solver_units(lambda p: y - _line(x, p), np.array([1.5e6, 1e14]), -box, box, [0, 1],
                        [(x, y, np.ones(60))]).unit
    assert np.spacing(1e14 / unit[1]) < 1e-10
    assert 1e5 < unit[0] < 1e7


def test_signals_on_large_offsets_nearly_all_settle() -> None:
    # A few do not, on any platform: the last bits of the simplex decide.
    x, rng, unsettled = np.linspace(0, 10, 60), np.random.default_rng(0), 0
    for _ in range(30):
        b, a = 10 ** rng.uniform(4, 8), 10.0 ** rng.choice([-9, -6, 6, 9])
        y = a * (_line(x, np.array([2, b])) + 0.02 * rng.standard_normal(60))
        unsettled += curve_fit(x, y, _line, [1.5 * a, b * a], max_iter=2000)["exitFlag"] == 0
    assert unsettled <= 4


def test_a_global_fit_of_series_in_different_units_with_error_bars() -> None:
    x = np.linspace(0, 10, 60)
    shape = _line(x, np.array([2, 1])) + 0.05 * _noise(60)
    scales = (1.0, 1e-9, 1e9)
    sets = [(x, s * shape) for s in scales]
    weights = [np.full(60, 1 / (0.05 * s) ** 2) for s in scales]
    for start in (1.0, 0.0):
        out = global_curve_fit.global_curve_fit(
            sets, _line, ["m", "b"], [], init_guess=[[start * s, 0.0] for s in scales],
            weights=weights)
        assert out["exitFlag"] == 1
        want = np.polyfit(x, shape, 1)
        for i, s in enumerate(scales):
            assert_allclose(np.array(out["params"][i]) / s, want, rtol=1e-5)
            assert_allclose(np.array(out["errors"][i]) / s, out["errors"][0], rtol=1e-5)
        assert_allclose(out["R2"], out["R2"][0], atol=1e-9)


def test_the_global_stall_check_also_runs_in_the_callers_units(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    true_simplex = global_curve_fit.initial_simplex

    def frozen(x0: Arr, transformed: Sequence[bool]) -> Arr:
        sim = true_simplex(x0, transformed)
        sim[:, 1] = x0[1]
        return sim

    monkeypatch.setattr(global_curve_fit, "initial_simplex", frozen)
    monkeypatch.setattr(global_curve_fit, "solver_units",
                        lambda *_a: Units(np.array([1.0, 2.0**-40]), 1.0))
    x = np.linspace(0, 1e6, 50)
    out = global_curve_fit.global_curve_fit(
        [(x, 1 + 4e-6 * x)], _line, ["m", "b"], [], init_guess=[[4e-6, 1e-12]])
    assert out["exitFlag"] == 0
    assert any("slot 2 never moved from its start value 1e-12" in w for w in out["warnings"])


def test_bands_of_ordinary_polynomials_far_up_their_axis_are_unchanged() -> None:
    x = np.linspace(38, 42, 100)
    u = x - 40
    y = 1 + 0.5 * u + 0.2 * u**2 + 0.02 * _noise(100)
    fcn = FIT_MODELS["Poly 4"]["fcn"]
    out = curve_fit(x, y, fcn, list(np.polyfit(x, y, 4)))
    new, old = (f(x, fcn, out["params"], out["covar"], 100, 5, mse=out["MSE"])
                for f in (fit_bands, frozen_stats.fit_bands))
    assert np.isfinite(new["ciHi"]).all()
    for key in ("ciLo", "ciHi", "piLo", "piHi"):
        assert np.array_equal(new[key], old[key])


def test_a_single_point_band_far_from_zero_is_not_zero_wide() -> None:
    u = np.linspace(0, 1, 50)
    y = 3 + 2 * u + 0.02 * _noise(50)
    out = curve_fit(1.7e9 + u, y, _line, [2.05, 3 - 2.05 * 1.7e9])
    band = fit_bands([1.7e9 + 0.5], _line, out["params"], out["covar"], 50, 2)
    assert np.isnan(band["ciHi"]).all()


def test_a_probe_outside_a_strict_model_never_raises() -> None:
    x = np.linspace(0, 10, 60)
    y = 1e-9 * (3 * np.exp(-x / 2) + 0.02 * _noise(60))

    def strict(xx: Arr, p: Arr) -> Arr:
        if not 0 < p[1] <= 20:
            raise RuntimeError("tau out of range")
        return np.asarray(p[0] * np.exp(-xx / p[1]), dtype=float)

    out = curve_fit(x, y, strict, [2e-9, 3.0])
    assert out["exitFlag"] == 1
    assert_allclose(out["params"], [3e-9, 2], rtol=0.05)


@pytest.mark.parametrize("start", [[np.inf, 1.0], [np.nan, 1.0]])
@pytest.mark.parametrize("sy", [1e-9, 1e200])
def test_impossible_input_is_answered_as_before(start: list[float], sy: float) -> None:
    x = np.linspace(0, 10, 40)
    y = sy * _line(x, np.array([2, 1]))
    with np.errstate(all="ignore"):
        for fit in (old_curve_fit, curve_fit):
            assert fit(x, y, _line, start, max_iter=50)["exitFlag"] == 0


def test_an_overflowing_logarithm_is_a_wall_in_a_scaled_solve() -> None:
    name, raised = "Two-Component (F+P)", 0
    spec, x = FIT_MODELS[name], np.linspace(0.5, 10, 40)
    for seed in range(12):
        y = 1e-4 * (0.3 + 0.2 * x + 0.02 * _noise(40, seed))
        args = (x, y, spec["fcn"], auto_guess(name, x, y))
        box = {"lower": spec["lb"], "upper": spec["ub"]}
        try:
            old_curve_fit(*args, **box)
        except OverflowError:
            raised += 1
        assert curve_fit(*args, **box)["R2"] > 0.98
    assert raised > 0


def test_the_prediction_limits_survive_where_the_noise_dominates_them() -> None:
    u = np.linspace(0, 150, 100)
    y = 3 + u / 75 + 0.02 * _noise(100)
    m = 1.02 / 75
    out = curve_fit(1.7e9 + u, y, _line, [m, 3 - m * 1.7e9])
    band = fit_bands(1.7e9 + u, _line, out["params"], out["covar"], 100, 2, mse=out["MSE"])
    near = curve_fit(u, y, _line, [m, 3])
    want = fit_bands(u, _line, near["params"], near["covar"], 100, 2, mse=near["MSE"])
    assert np.isnan(band["ciHi"]).any()
    assert_allclose(band["piHi"] - band["yFit"], want["piHi"] - want["yFit"], rtol=0.02)


@pytest.mark.parametrize("name", ["Linear", "Gaussian", "Exponential Decay", "Logistic"])
def test_a_band_on_a_fine_ordinary_grid_costs_what_it_did(name: str) -> None:
    fcn, p = FIT_MODELS[name]["fcn"], {"Linear": [2.0, 1.0], "Gaussian": [50.0, 44.0, 3.0],
        "Exponential Decay": [5.0, 20.0, 1.0], "Logistic": [5.0, 0.4, 45.0, 1.0]}[name]
    y = fcn(FINE, np.array(p)) + 0.05 * _noise(FINE.size)
    fit = curve_fit(FINE, y, fcn, p)
    runs: list[Any] = []
    for engine in (frozen_stats.fit_bands, fit_bands):
        calls = [0]

        def counted(x: Arr, q: Arr, calls: list[int] = calls) -> Arr:
            calls[0] += 1
            return np.asarray(fcn(x, q), dtype=float)

        band = engine(FINE, counted, fit["params"], fit["covar"], FINE.size, len(p))
        runs.append((calls[0], band["ciHi"].tobytes()))
    assert runs[0] == runs[1]




def test_a_shrunk_step_gives_an_accurate_column() -> None:
    x, p = 1e6 + np.linspace(-1, 1, 200), np.array([20.0, 1e6 + 0.02, 0.05])
    y = _gauss(x, p)
    rules = step_rules([(x, y, np.ones(200))], True, float(np.linalg.norm(y)))
    box = np.full(3, np.inf)
    got = careful_jacobian(lambda q: _gauss(x, q), p, [0, 1, 2], -box, box, rules)
    exact = y * (x - p[1]) / p[2] ** 2
    assert got.reduced
    assert np.max(np.abs(got.jac[:, 1] - exact)) < 2e-8 * np.max(np.abs(exact))


@pytest.mark.parametrize("scale", [1e-9, 1e-6, 1e7])
def test_a_parameter_on_its_bound(scale: float) -> None:
    # As a logarithm it has no scale: the Hessian's steps along the covariance axes
    # overflowed exp and took the whole fit down.
    x = np.linspace(0, 10, 60)
    for seed in range(6):
        y = 3 * np.exp(-x / 2) - 0.05 + 0.02 * _noise(60, seed)

        def decay(xx: Arr, p: Arr) -> Arr:
            return np.asarray(p[0] * np.exp(-xx / p[1]) + p[2], dtype=float)

        raw = np.array([scale, 1.0, scale])
        ref = curve_fit(x, y, decay, [2, 3, 0.1], lower=[0, 0, 0])
        out = curve_fit(x, scale * y, decay, list(raw * [2, 3, 0.1]), lower=[0, 0, 0])
        joint = global_curve_fit.global_curve_fit(
            [(x, scale * y)], decay, ["a", "t", "c"], [], lower=[0, 0, 0],
            init_guess=[list(raw * [2, 3, 0.1])])
        assert out["exitFlag"] == joint["exitFlag"] == 1
        assert_allclose(out["params"][:2] / raw[:2], ref["params"][:2], rtol=1e-4)
        assert_allclose(joint["params"][0][:2], out["params"][:2], rtol=1e-4)
        # A box: the Hessian may be undefined, never hundreds of times too small.
        box = curve_fit(x, scale * y, decay, list(raw * [2, 3, 0.1]), lower=[0, 0, 0],
                        upper=list(raw * [2.5, 10, 1]), covariance="hessian")
        ratio = box["errorsHessian"][1] / box["errorsJtj"][1]
        assert np.isnan(ratio) or ratio > 0.1


def test_a_narrow_peak_beside_a_floor_on_ordinary_data() -> None:
    x = np.linspace(1540, 1560, 400)
    y = _gauss(x, np.array([20, 1550.02, 0.1])) - 0.2 + 0.3 * _noise(400)

    def peak(xx: Arr, p: Arr) -> Arr:
        return _gauss(xx, p) + p[3]

    args = (x, y, peak, [18, 1550, 0.12, 0.1])
    lower = [-np.inf, -np.inf, 0, 0]
    out, old = (f(*args, lower=lower) for f in (curve_fit, old_curve_fit))
    assert np.array_equal(out["params"], old["params"]) and out["exitFlag"] == old["exitFlag"]


def test_the_reason_for_not_converging_quotes_the_callers_units() -> None:
    x = np.linspace(0, 10, 40) * 1e-9
    y = _line(x, np.array([2e9, 1])) + 0.02 * _noise(40)
    out = global_curve_fit.global_curve_fit(
        [(x, y)], _line, ["m", "b"], [], init_guess=[[1e9, 0.9]], upper=[1.5e9, np.inf],
        max_iter=60)
    assert out["exitFlag"] == 0
    assert any("parameter m" in w and "upper bound 1.5e+09" in w for w in out["warnings"])


def test_limits_lost_to_round_off_are_blank_for_predictions_too() -> None:
    u = np.linspace(0, 1, 50)
    y = 3 + 2 * u + 0.02 * _noise(50)
    out = curve_fit(1.7e9 + u, y, _line, [2.05, 3 - 2.05 * 1.7e9])
    band = fit_bands(1.7e9 + u, _line, out["params"], out["covar"], 50, 2, mse=out["MSE"])
    assert np.isnan(band["ciHi"]).all() and np.isnan(band["piHi"]).all()


@pytest.mark.parametrize(("shift", "at"), [(1e5, 0.5), (1e4, 0.95), (1e5, -0.6)])
def test_a_narrow_peak_whose_position_is_bounded_to_the_x_range(shift: float, at: float) -> None:
    # The bound is nearer than one ordinary step (6e-6 of the position).
    u = np.linspace(-1, 1, 120)

    def peak(xx: Arr, p: Arr) -> Arr:
        return _gauss(xx, p) + p[3]

    y = peak(u, np.array([20, at, 0.05, 3])) + 0.3 * _noise(120)
    ref = curve_fit(u, y, peak, [18, at, 0.06, 2.5])
    out = curve_fit(u + shift, y, peak, [18, at + shift, 0.06, 2.5],
                    lower=[0, shift - 1, 0, 0], upper=[100, shift + 1, 1, 100])
    assert_allclose(out["errors"], ref["errors"], rtol=1e-3)


@pytest.mark.parametrize("value", [1e-12, 1e-9, 1e12])
def test_constant_data_of_any_size_are_fitted(value: float) -> None:
    out = curve_fit(np.linspace(0, 1, 60), np.full(60, value), _line, [value, 2 * value])
    assert_allclose(out["params"][1], value, rtol=1e-6)
    assert abs(out["params"][0]) < 1e-6 * value


def test_a_single_point_band_on_an_ordinary_axis_is_unchanged() -> None:
    x = np.linspace(43, 47, 100)
    y = 1 + 0.2 * (x - 45) ** 2 + 0.02 * _noise(100)
    fcn = FIT_MODELS["Poly 4"]["fcn"]
    out = curve_fit(x, y, fcn, list(np.polyfit(x, y, 4)))
    for at in (44.0, 45.0, 46.5):
        new, old = (f([at], fcn, out["params"], out["covar"], 100, 5, mse=out["MSE"])
                    for f in (fit_bands, frozen_stats.fit_bands))
        assert np.array_equal(new["ciHi"], old["ciHi"]) and np.array_equal(new["piLo"], old["piLo"])


@pytest.mark.parametrize("sy", [1e-6, 1e6, 1e9])
def test_hessian_errors_of_correlated_parameters_transform_with_the_units(sy: float) -> None:
    # The peak lies outside the data: a long curved valley.
    spec, x = FIT_MODELS["Lorentzian"], np.linspace(0.5, 10, 40)
    clean = spec["fcn"](x, np.array([3, -0.7, 1]))
    box = {"lower": spec["lb"], "upper": spec["ub"], "covariance": "hessian"}
    for seed in (6, 8, 2):
        y = clean + 0.03 * np.ptp(clean) * _noise(40, seed)
        ref = curve_fit(x, y, spec["fcn"], [3, -0.7, 1], **box)
        p, unit = ref["params"], np.array([sy, 1, 1])
        out = curve_fit(x, sy * y, spec["fcn"], list(p * unit), **box)
        assert_allclose(out["errors"] / unit, ref["errors"], rtol=0.02)


def test_hessian_errors_of_a_bounded_slope_far_from_zero_are_not_worse_than_before() -> None:
    x = 45000 + np.linspace(0, 1, 60)
    y = 2 * (x - 45000) + 1 + 0.05 * _noise(60)
    start = [2.05, 1 - 2.05 * 45000]
    out, old = (f(x, y, _line, start, lower=[0, -np.inf], covariance="hessian")
                for f in (curve_fit, old_curve_fit))
    true = out["errorsJtj"][0]
    assert abs(np.log(out["errors"][0] / true)) <= abs(np.log(old["errors"][0] / true)) + 1e-9


@pytest.mark.parametrize("name", ["Exponential Decay", "Saturation Growth"])
@pytest.mark.parametrize(("sx", "sy"), [(1e-9, 1.0), (1.0, 1e-9), (1e-9, 1e-9), (1e9, 1e9)])
def test_a_band_where_a_tiny_parameter_has_no_effect(name: str, sx: float, sy: float) -> None:
    # On the plateau the decay time does nothing: its column is zero, not whatever a step
    # grown until it matters would give.
    fcn, unit = FIT_MODELS[name]["fcn"], np.array([sy, sx, sy])
    p, cov = np.array([3, 1, 0.5]), np.diag([0.03, 0.05, 0.012]) ** 2
    for grid in (np.linspace(40, 60, 200), np.array([25.0]), np.linspace(0, 60, 50)):
        ref = frozen_stats.fit_bands(grid, fcn, p, cov, 50, 3)
        out = fit_bands(sx * grid, fcn, p * unit, cov * np.outer(unit, unit), 50, 3)
        assert_allclose((out["ciHi"] - out["yFit"]) / sy, ref["ciHi"] - ref["yFit"], rtol=1e-5)


def _decay_on_a_line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] + p[1] * x + p[2] * np.exp(-x / p[3]), dtype=float)


@pytest.mark.parametrize("sx", [1.0, 1e-9, 1e-6, 1e9])
def test_an_undetermined_parameter_has_no_small_error_at_any_scale(sx: float) -> None:
    # The decay (tau = 2) is over before the first point at 80.
    x, unit = np.linspace(80, 180, 40), np.array([1, 1 / sx, 1, sx])
    for seed in range(4):
        y = 1 + 0.5 * x + 0.05 * _noise(40, seed)
        out = curve_fit(sx * x, y, _decay_on_a_line, list(unit * [1.03, 0.51, 3.1, 2.06]))
        err = out["errors"][3] / sx
        assert np.isnan(err) or err > 10  # five times tau itself


def test_a_missing_x_in_the_grid_does_not_switch_the_offset_rules_off() -> None:
    u = np.linspace(0, 1, 50)
    y = 3 + 2 * u + 0.02 * _noise(50)
    line = curve_fit(1.7e9 + u, y, _line, [2.05, 3 - 2.05 * 1.7e9])
    peak = [20.0, 1e6, 0.05]
    cov = np.diag([0.2, 5e-4, 5e-4]) ** 2
    near = np.linspace(-0.2, 0.2, 41)
    with np.errstate(invalid="ignore"):
        lost = fit_bands(np.r_[1.7e9 + u, np.nan], _line, line["params"], line["covar"], 50, 2)
        band = fit_bands(np.r_[1e6 + near, np.nan], _gauss, peak, cov, 50, 3)
    want = fit_bands(near, _gauss, [20, 0, 0.05], cov, 50, 3)
    assert np.isnan(lost["ciHi"]).all()
    assert_allclose((band["ciHi"] - band["yFit"])[:-1], want["ciHi"] - want["yFit"], rtol=1e-2)


@pytest.mark.parametrize("points", [[0.0], [0.03], [0.1], [0.05, 0.05], [-1e6, 0.035]])
def test_a_band_at_a_few_points_beside_a_narrow_far_peak(points: list[float]) -> None:
    cov, at = np.diag([0.2, 5e-4, 5e-4]) ** 2, np.array(points)
    band = fit_bands(1e6 + at, _gauss, [20, 1e6, 0.05], cov, 50, 3)
    want = fit_bands(at, _gauss, [20, 0, 0.05], cov, 50, 3)
    assert_allclose(band["ciHi"] - band["yFit"], want["ciHi"] - want["yFit"], rtol=1e-2)


@pytest.mark.parametrize("sx", [1e-9, 1e9])
def test_an_undetermined_bounded_parameter_has_no_small_error_either(sx: float) -> None:
    x, unit = np.linspace(80, 180, 40), np.array([1, 1 / sx, 1, sx])
    for seed in range(4):
        y = 1 + 0.5 * x + 0.05 * _noise(40, seed)
        out = curve_fit(sx * x, y, _decay_on_a_line, list(unit * [1.03, 0.51, 3.1, 2.06]),
                        lower=[-np.inf, -np.inf, 0, 0])
        err = out["errors"][3] / sx
        assert np.isnan(err) or err > 10  # five times tau itself


def test_a_band_of_a_tiny_drift_on_a_large_baseline_is_unchanged() -> None:
    # 5 MHz read for a day: a slope of 1e-9 +- 1e-8 needs no narrower step, and a step
    # relative to it drowns in the round-off of the baseline.
    t = np.linspace(0, 86400, 200)
    for seed in range(5):
        y = 5e6 + 0.01 * _noise(200, seed)
        out = curve_fit(t, y, _line, [0.0, 5e6])
        new, old = (f(t, _line, out["params"], out["covar"], 200, 2, mse=out["MSE"])
                    for f in (fit_bands, frozen_stats.fit_bands))
        for key in ("ciLo", "ciHi", "piLo", "piHi"):
            assert np.array_equal(new[key], old[key])


@pytest.mark.parametrize(("base", "amp", "noise"), [(3e5, 3, 1e-4), (1e6, 3, 1e-4),
                                                    (5e6, 30, 1e-2)])
def test_redundant_parameters_on_a_large_baseline_have_no_plausible_error(
    base: float, amp: float, noise: float
) -> None:
    # The amplitude and the origin of a decay: one effect, two parameters.
    x = np.linspace(0, 10, 1000)

    def shifted(xx: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.exp(-(xx - p[3]) / p[1]) + p[2], dtype=float)

    y = shifted(x, np.array([amp, 2, base, 0.5])) + noise * _noise(1000)
    out = curve_fit(x, y, shifted, [1.07 * amp, 1.9, base + 0.1, 0.6])
    assert np.isnan(out["errors"][0]) or out["errors"][0] > 1e4 * amp
    held = curve_fit(x, y, shifted, [1.07 * amp, 1.9, base + 0.1, 0.5],
                     fixed=[False, False, False, True])
    plain = curve_fit(x, y - base, shifted, [1.07 * amp, 1.9, 0.1, 0.5],
                      fixed=[False, False, False, True])
    assert_allclose(held["errors"][:3], plain["errors"][:3], rtol=1e-3)


def test_errors_of_a_model_with_jumps_away_from_zero() -> None:
    # The curvature check runs there; every wide step crosses a jump of the sawtooth, and
    # one shrunk inside the jump would give a derivative that means nothing.
    spec, u = FIT_MODELS["SawtoothWave"], np.linspace(0, 100, 1500)
    p = np.array([3.2, 1, 2, 9.7])
    away = 9.7 * 2000  # whole periods
    for seed in range(8):
        clean = spec["fcn"](u + away, p + [away, 0, 0, 0])
        y = clean + 0.02 * np.ptp(clean) * _noise(1500, seed)
        start = list(p + [away, 0, 0, 0])
        out, old = (f(u + away, y, spec["fcn"], start, lower=spec["lb"], upper=spec["ub"])
                    for f in (curve_fit, old_curve_fit))
        assert np.array_equal(out["params"], old["params"])
        if np.isfinite(old["errors"]).all() and old["errors"].max() < 1:
            assert_allclose(out["errors"][1:], old["errors"][1:], rtol=0.1)


def test_error_bars_on_an_axis_from_zero_are_untouched() -> None:
    # However finely sampled: 3000 points, features narrow and wide.
    x = np.linspace(0, 100, 3000)
    for name in ("Lorentzian", "Richards", "SawtoothWave", "DoubleExpOffset", "Pulse"):
        spec = FIT_MODELS[name]
        true = 1.2 * np.array(spec["p0"], dtype=float)
        y = spec["fcn"](x, true)
        y = y + 0.02 * np.ptp(y) * _noise(3000, 1)
        out, old = (f(x, y, spec["fcn"], list(1.03 * true), lower=spec["lb"], upper=spec["ub"],
                      max_iter=700) for f in (curve_fit, old_curve_fit))
        for key in ("params", "errors", "errorsHessian"):
            assert np.array_equal(out[key], old[key], equal_nan=True), name


@pytest.mark.parametrize("widths", [4, 6, 8, 20])
@pytest.mark.parametrize(("shift", "width"), [(1e5, 0.05), (8000, 0.004), (1e6, 0.05)])
def test_a_narrow_far_peak_on_a_grid_of_a_few_widths(
    shift: float, width: float, widths: int
) -> None:
    # The first step throws the peak off the grid altogether.
    u = np.linspace(-widths, widths, 80) * width

    def peak(xx: Arr, p: Arr) -> Arr:
        return _gauss(xx, p) + p[3]

    y = peak(u, np.array([20, 0.2 * width, width, 3])) + 0.1 * _noise(80)
    ref = curve_fit(u, y, peak, [19, 0, 1.1 * width, 2.8])
    want = ref["params"] + [0, shift, 0, 0]
    out = curve_fit(u + shift, y, peak, list(want))
    assert_allclose(out["errors"], ref["errors"], rtol=1e-3)
    band, true = (fit_bands(u + s, peak, q, ref["covar"], 80, 4)
                  for s, q in ((shift, want), (0.0, ref["params"])))
    assert_allclose(band["ciHi"] - band["yFit"], true["ciHi"] - true["yFit"], rtol=5e-3)


def test_errors_of_a_step_seen_only_by_its_first_points_are_kept() -> None:
    # Data on a plateau count as a baseline; A and C differ in a few points only.
    spec, x = FIT_MODELS["Logistic"], np.linspace(5, 300, 1500)
    y = spec["fcn"](x, np.array([1.2, 1.2, 0, 0]))
    y = y + 0.02 * np.ptp(y) * _noise(1500, 1)
    out, old = (f(x, y, spec["fcn"], [1.236, 1.236, 0, 0], lower=spec["lb"], upper=spec["ub"])
                for f in (curve_fit, old_curve_fit))
    assert_allclose(out["errors"], old["errors"], rtol=0.15)


@pytest.mark.parametrize("offset", [1e4, 1e6])
@pytest.mark.parametrize(("base", "spread"), [(1e3, 1e-6), (1e4, 1e-5), (1.0, 1e-6)])
def test_a_zero_slope_far_from_zero_leaves_its_start(
    offset: float, base: float, spread: float
) -> None:
    # Its unit is what tilts the data: moving them as a whole is the intercept's part.
    # Measured with that part, the slope never moved and the fit "converged" at R2 = 0.
    u = np.linspace(0, 1, 25)
    for seed in range(6):
        y = base + spread * (3 * u + _noise(25, seed))
        out = curve_fit(offset + u, y, _line, [0, y.mean()])
        joint = global_curve_fit.global_curve_fit(
            [(offset + u, y)], _line, ["m", "b"], [], init_guess=[[0, y.mean()]])
        slope = np.polyfit(u, y - y.mean(), 1)[0]
        for got in (out["params"][0], joint["params"][0][0]):
            assert abs(got - slope) < 0.05 * spread


def test_a_zero_slope_gets_the_same_unit_wherever_x_starts() -> None:
    u, w, box = np.linspace(0, 1, 50), np.ones(50), np.full(2, np.inf)
    units = []
    for offset in (0.0, 1e2, 1e4, 1e6):
        y = 1e-6 * (3 * u + 1)
        found = solver_units(lambda p, x=offset + u, y=y: y - _line(x, p), np.zeros(2), -box, box,
                             [0, 1], [(offset + u, y, w)])
        units.append(found.unit[0])
    assert len(set(units)) == 1


@pytest.mark.parametrize("offset", [1e5, 1e6, 1e8, 1.7e9])
def test_errors_of_a_line_whose_intercept_ends_near_zero(offset: float) -> None:
    u = np.linspace(0, 1, 100)
    noise = 0.02 * _noise(100)
    ref = curve_fit(u, 2 * u + noise, _line, [2, 0])
    for start in (0.0, 1e-6, 0.3):
        x = offset + u
        out = curve_fit(x, 2 * x + noise, _line, [1, start])
        if abs(out["params"][0] - ref["params"][0]) > ref["errors"][0]:
            continue  # stopped elsewhere, as before: the residual scale differs
        assert_allclose(out["errors"][0], ref["errors"][0], rtol=0.02)
        assert_allclose(out["errors"][1], offset * ref["errors"][0], rtol=0.02)
    x = offset + u
    assert np.isfinite(curve_fit(x, 2 * x + noise, _line, [2, 0])["errors"]).all()


@pytest.mark.parametrize("sx", [1e-9, 1e-6, 1e6, 1e9])
@pytest.mark.parametrize("base", [0.0, 1e3, 1e4, 1e5])
@pytest.mark.parametrize("floor", [-np.inf, 0.0])
def test_a_bounded_peak_on_a_large_baseline_in_other_units(
    sx: float, base: float, floor: float
) -> None:
    x, rng = np.linspace(0, 10, 50), np.random.default_rng(0)

    def peak(xx: Arr, p: Arr) -> Arr:
        return _gauss(xx, p) + p[3]

    for _ in range(4):
        y = peak(x, np.array([4, 5, 1.2, base + 1])) + 0.08 * rng.standard_normal(50)
        start = [4 * rng.uniform(0.7, 1.4), 5 + rng.uniform(-0.8, 0.8),
                 1.2 * rng.uniform(0.7, 1.4), y.mean()]
        ref = curve_fit(x, y, peak, start, lower=[0, 0, 0, floor])
        unit = np.array([1, sx, sx, 1])
        out = curve_fit(sx * x, y, peak, list(start * unit), lower=[0, 0, 0, floor])
        assert ref["R2"] > 0.9
        assert_allclose(out["params"] / unit, ref["params"], rtol=1e-3)


@pytest.mark.parametrize(("shift", "span"), [(1e4, 1.0), (1e5, 1.0), (3e5, 1.0), (1e6, 1.0),
                                             (3e6, 1.0), (1.7e9, 7200.0), (1.7e9, 3600.0)])
def test_a_wave_far_from_zero_has_the_right_error_or_none(shift: float, span: float) -> None:
    u = np.linspace(0, span, 120)
    freq = 2.3 / span

    def wave(x: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.sin(2 * np.pi * p[1] * x + p[2]) + p[3], dtype=float)

    for seed in range(6):
        y = wave(u, np.array([2, freq, 1, 5])) + 0.06 * _noise(120, seed)
        ref = curve_fit(u, y, wave, [2, freq, 1, 5])
        a, f, phase, c = ref["params"]
        start = [a, f, np.mod(phase - 2 * np.pi * f * shift, 2 * np.pi), c]
        out = curve_fit(u + shift, y, wave, start)
        if out["R2"] < ref["R2"] - 1e-3:
            continue
        ratio = out["errors"][1] / ref["errors"][1]
        assert np.isnan(ratio) or 0.9 < ratio < 1.2
        assert np.isfinite(ratio) or shift / span >= 1e5


@pytest.mark.parametrize("offset", [1e4, 1e6, 1.7e9])
def test_errors_of_a_slope_that_ends_on_its_bound_far_from_zero(offset: float) -> None:
    u = np.linspace(0, 1, 60)
    y = 1 - 0.05 * u + 0.02 * _noise(60)
    out = curve_fit(offset + u, y, _line, [1e-3, 1 - 1e-3 * offset], lower=[0, -np.inf])
    scale = np.sqrt(out["chiSqRed"] / np.sum((u - u.mean()) ** 2))
    if offset == 1e4:
        assert out["params"][0] < 1e-3  # on the bound
    if out["params"][0] < 1e-3:
        assert_allclose(out["errorsJtj"][0], scale, rtol=0.02)


def test_a_singular_hessian_is_no_hessian() -> None:
    for angle in np.linspace(0, 3, 40):
        axis = np.array([np.cos(angle), np.sin(angle)])
        got = whitened_hessian_covariance(
            lambda p, axis=axis: 1 + float(axis @ p) ** 2, np.zeros(2), np.eye(2), 1.0,
            [False, False])
        assert got is None or np.max(got) > 1e6


@pytest.mark.parametrize(("offset", "span"), [(1.7e9, 3600.0), (1e6, 10.0), (1e5, 10.0)])
def test_small_y_far_from_zero_is_solved_as_before(offset: float, span: float) -> None:
    u = np.linspace(0, 1, 50)
    for scale, seed in [(1e-5, 0), (1e-5, 1), (1e-6, 2), (1e-6, 3)]:
        y = scale * (20 * u + 1 + 0.4 * _noise(50, seed))
        x = offset + span * u
        out, old = (f(x, y, _line, [0, y.mean()]) for f in (curve_fit, old_curve_fit))
        assert np.array_equal(out["params"], old["params"])
        assert (out["exitFlag"], out["nIter"]) == (old["exitFlag"], old["nIter"])


@pytest.mark.parametrize("offset", [1e4, 1e5, 1e6])
@pytest.mark.parametrize("shape", ["power", "pole", "line"])
def test_a_band_far_from_zero_is_right_or_blank(offset: float, shape: str) -> None:
    def curve(x: Arr, p: Arr) -> Arr:
        tail = {"power": lambda: p[3] * (x / offset) ** p[4],
                "pole": lambda: p[3] * offset / (x + p[4]),
                "line": lambda: p[3] * (x - offset) + p[4]}[shape]()
        return np.asarray(_gauss(x, p) + tail, dtype=float)

    x = offset + np.linspace(0, 1, 80)
    p = np.array([5, offset + 0.5, 0.1, 2.0, {"power": 1.5, "pole": 3.0, "line": 1.0}[shape]])
    for seed in range(3):
        y = curve(x, p) + 0.02 * _noise(80, seed)
        out = curve_fit(x, y, curve, list(p), max_iter=200)
        if out["covar"] is None:
            continue
        band = fit_bands(x, curve, out["params"], out["covar"], 80, 5)
        # Any such tail is a straight line over one span: the oracle fits that.
        near = curve_fit(x - offset, y, lambda u, q: _gauss(u, q) + q[3] * u + q[4],
                         [5, 0.5, 0.1, out["yFit"][-1] - out["yFit"][0], y[0]])
        want = fit_bands(x - offset, lambda u, q: _gauss(u, q) + q[3] * u + q[4], near["params"],
                         near["covar"], 80, 5)
        ratio = (band["ciHi"] - band["yFit"]) / (want["ciHi"] - want["yFit"])
        assert np.all(np.isnan(ratio) | ((ratio > 0.75) & (ratio < 1.35)))
        assert shape == "pole" or np.isfinite(ratio).all()


def test_errors_beside_a_constant_in_a_far_larger_unit_are_kept() -> None:
    x = 4e7 + np.linspace(0, 1e4, 60)

    def peak(xx: Arr, p: Arr) -> Arr:
        return _gauss(xx, p) + p[3] / (xx + p[4])

    p = np.array([5, 4e7 + 5e3, 1e3, 4e7, 10.0])
    for seed in range(3):
        y = peak(x, p) + 0.02 * _noise(60, seed)
        out, old = (f(x, y, peak, list(p), max_iter=300) for f in (curve_fit, old_curve_fit))
        if np.isfinite(old["errors"]).all():
            assert_allclose(out["errors"][:3], old["errors"][:3], rtol=0.1)


def _gauss_offset(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-0.5 * ((x - p[1]) / p[2]) ** 2) + p[3], dtype=float)


def _curie(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] / (x + p[1]) + p[2], dtype=float)


def _exp_offset(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


@pytest.mark.parametrize("sy", [1e-9, 1e-7, 1e-6, 1e-5, 1e6, 1e9])
@pytest.mark.parametrize(("fcn", "hi", "truth", "start"), [
    (_exp_offset, 10.0, [3, 2, 2], [2, 3, 0]), (_exp_offset, 10.0, [3, 2, 15], [2, 3, 0]),
    (_curie, 300.0, [20, 5, 15], [20, 5, 0]), (_curie, 300.0, [20, 5, 15], [18, 4, 0]),
])
def test_bounded_amplitude_with_its_offset_started_at_zero(
    fcn: Any, hi: float, truth: list[float], start: list[float], sy: float
) -> None:
    x, unit = np.linspace(2, hi, 50), np.array([sy, 1, sy])
    for seed in range(6):
        clean = fcn(x, np.array(truth, dtype=float))
        y = clean + 0.02 * np.ptp(clean) * _noise(50, seed)
        ref = curve_fit(x, y, fcn, start, lower=[0, 0, -np.inf])
        out = curve_fit(x, sy * y, fcn, list(start * unit), lower=[0, 0, -np.inf])
        joint = global_curve_fit.global_curve_fit(
            [(x, sy * y)], fcn, ["a", "b", "c"], [], init_guess=[list(start * unit)],
            lower=[0, 0, -np.inf])
        assert ref["R2"] > 0.95 and out["exitFlag"] == joint["exitFlag"] == 1
        assert_allclose(out["params"] / unit, ref["params"], rtol=1e-3)
        assert_allclose(joint["params"][0] / unit, ref["params"], rtol=1e-3)


def test_a_bounded_start_is_never_about_one_unit_from_its_bound() -> None:
    x, w, box = np.linspace(0, 10, 50), np.ones(50), np.full(3, np.inf)
    lower = np.array([0, 0, -np.inf])
    for amplitude in 1e-6 * 2.0 ** np.linspace(-3, 3, 25):
        p = np.array([amplitude, 3.0, 0.0])
        y = 1e-6 * _exp_offset(x, np.array([3, 2, 2]))
        unit = solver_units(lambda q, y=y: y - _exp_offset(x, q), p, lower, box, [0, 1, 2],
                            [(x, y, w)]).unit
        assert abs(np.log(p[0] / unit[0])) >= np.log(8) - 1e-9


@pytest.mark.parametrize("sy", [1e-9, 1e-6, 1e6, 1e9])
@pytest.mark.parametrize("offset", [-1.0, 15.0])
@pytest.mark.parametrize("bound", [0.0, -np.inf])
def test_an_offset_started_at_zero_finds_its_baseline(
    offset: float, bound: float, sy: float
) -> None:
    x, unit = np.linspace(2, 300, 50), np.array([sy, 1, sy])
    truth, lower = np.array([20, 5, offset]), [bound, bound, -np.inf]
    for seed in range(5):
        clean = _curie(x, truth)
        y = clean + 0.02 * np.ptp(clean) * _noise(50, seed)
        best = curve_fit(x, y, _curie, list(truth))
        out = curve_fit(x, sy * y, _curie, [18 * sy, 4, 0], lower=lower)
        assert best["exitFlag"] == out["exitFlag"] == 1
        assert_allclose(out["params"] / unit, best["params"], rtol=1e-3)


@pytest.mark.parametrize("baseline", [1e4, 1.5e5, 1e6, 1e8])
def test_band_on_a_large_baseline_when_the_centre_is_near_zero(baseline: float) -> None:
    def peak(x: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.exp(-(((x - p[1]) / p[2]) ** 2)) + p[3], dtype=float)

    x = np.linspace(-1000, 1000, 81)
    for seed in range(6):
        y = peak(x, np.array([2, 0, 300, 0.0])) + 0.01 * _noise(81, seed)
        fit = curve_fit(x, y, peak, [2, 0, 300, 0])
        shifted = np.array(fit["params"]) + [0, 0, 0, baseline]
        flat, high = (fit_bands(x, peak, p, fit["covar"], 81, 4)
                      for p in (fit["params"], shifted))
        assert_allclose(high["ciHi"] - high["yFit"], flat["ciHi"] - flat["yFit"], rtol=0.02)


@pytest.mark.parametrize("noise", [0.1, 0.3])
def test_band_on_a_large_baseline_of_a_weakly_determined_time_constant(noise: float) -> None:
    x = np.linspace(0, 10, 80)

    def columns(p: Arr) -> Arr:
        fall = np.exp(-x / p[1])
        return np.stack([fall, p[0] * fall * x / p[1] ** 2, np.ones(80)], axis=1)

    for seed in range(3):  # later seeds have no finite optimum
        clean = _exp_offset(x, np.array([3, 100, 500.0]))
        y = clean + noise * np.std(clean) * np.random.default_rng(seed).standard_normal(80)
        out = curve_fit(x, y, _exp_offset, [3, 100, 500])
        jac = columns(np.array(out["params"]))
        left, _ = np.linalg.qr(jac)  # leverage: no covariance, so nothing cancels
        want = 1.9912543953883848 * np.sqrt(out["chiSqRed"] * np.sum(left**2, axis=1))
        band = fit_bands(x, _exp_offset, out["params"], out["covar"], 80, 3)
        assert_allclose(band["ciHi"] - band["yFit"], want, rtol=0.05)


@pytest.mark.parametrize("sy", [1e-9, 1e-6, 1e6, 1e9])
@pytest.mark.parametrize("sign", [1.0, -1.0])
def test_a_zero_start_beside_a_one_sided_bound(sign: float, sy: float) -> None:
    x, free, unit = np.linspace(0, 10, 60), [np.inf] * 3, np.array([sy, 1, sy])

    def saturation(xx: Arr, p: Arr) -> Arr:
        return np.asarray(p[2] - sign * p[0] * np.exp(-xx / p[1]), dtype=float)

    near = {"lower": [0, 0, -sy], "upper": free} if sign > 0 else {
        "lower": [0, 0, -np.inf], "upper": [np.inf, np.inf, sy]}
    truth = np.array([5, 2.5, 20 * sign])
    right = 0
    for seed in range(5):
        y = saturation(x, truth) + 0.025 * _noise(60, seed)
        best = curve_fit(x, y, saturation, list(truth))
        out = curve_fit(x, sy * y, saturation, [4 * sy, 2, 0], **near)
        right += out["exitFlag"] == 1 and np.allclose(out["params"] / unit, best["params"], 1e-3)
    assert right >= 4  # over 24 seeds and 20 settings, 1 fit of 480 takes a path to nowhere


@pytest.mark.parametrize("sy", [1e-9, 1e-6, 1e6, 1e9])
@pytest.mark.parametrize("baseline", [10.0, 40.0, 400.0])
def test_a_peak_whose_offset_starts_at_zero_finds_its_baseline(baseline: float, sy: float) -> None:
    x, unit = np.linspace(0, 10, 60), np.array([sy, 1, 1, sy])
    truth = np.array([2, 4.5, 0.9, baseline])
    for seed in range(5):
        y = _gauss_offset(x, truth) + 0.04 * _noise(60, seed)
        best = curve_fit(x, y, _gauss_offset, list(truth))
        out = curve_fit(x, sy * y, _gauss_offset, [2.2 * sy, 4.6, 1.0, 0])
        assert out["exitFlag"] == 1
        assert_allclose(out["params"] / unit, best["params"], rtol=1e-3)


@pytest.mark.parametrize("sx", [1e-9, 1e-6, 1e6, 1e8])
def test_a_position_and_width_behind_an_amplitude_of_zero_get_a_unit(sx: float) -> None:
    x, unit = np.linspace(0, 10, 60), np.array([1, sx, sx, 1])
    truth, inf = np.array([2, 4.5, 0.9, 0.5]), np.inf
    right = 0
    for seed in range(8):
        y = _gauss_offset(x, truth) + 0.04 * _noise(60, seed)
        best = curve_fit(x, y, _gauss_offset, list(truth))
        out = curve_fit(sx * x, y, _gauss_offset, [0, 4.6 * sx, 1.1 * sx, 0],
                        lower=[0, -inf, 0, -inf])
        right += out["exitFlag"] == 1 and np.allclose(out["params"] / unit, best["params"], 1e-3)
    assert right >= 7
    got = solver_units(lambda p: _gauss_offset(sx * x, truth * unit) - _gauss_offset(sx * x, p),
                       np.array([0, 4.6 * sx, 1.1 * sx, 0]), np.array([0, -inf, 0, -inf]),
                       np.full(4, inf), [0, 1, 2, 3], [(sx * x, y, np.ones(60))]).unit
    assert np.all((got[1:3] > sx / 64) & (got[1:3] < sx * 64))
