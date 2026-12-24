"""The cases reported in BUG-047, one test each.

Oracle: scipy ``curve_fit`` on the same problem scaled by hand to order 1.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray
from scipy import stats
from scipy.optimize import curve_fit as scipy_fit

from _frozen_fit_engine.fitting import curve_fit as old_curve_fit
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_scaling import Units, solver_units
from quantized.calc.fit_stats import fit_bands, fit_compare
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit
from quantized.calc.global_fit import global_fit

Arr = NDArray[np.float64]
Model = Callable[[Arr, Arr], Arr]
OPEN = -np.inf


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


def _decay(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


def _peak(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-((x - p[1]) ** 2) / (2 * p[2] ** 2)) + p[3], dtype=float)


def _noise(n: int, seed: int = 3) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


def _oracle(
    fcn: Model, x: Arr, y: Arr, truth: Sequence[float], unit: Sequence[float], sy: float
) -> tuple[Arr, Arr]:
    """``(params, errors)`` of the fit in ``p / unit`` and ``y / sy``."""
    s = np.array(unit)
    q, cov = scipy_fit(lambda xx, *q: fcn(xx, np.array(q) * s) / sy, x, y / sy, p0=truth,
                       xtol=1e-14, ftol=1e-14)
    return np.asarray(q * s), np.asarray(np.sqrt(np.diag(cov)) * s)


def _agrees(out: dict[str, Any], want: Arr, se: Arr) -> None:
    assert out["exitFlag"] == 1, out["warnings"]
    assert np.max(np.abs(np.asarray(out["params"]) - want) / se) < 1e-3
    assert_allclose(out["errors"], se, rtol=1e-3)


def _one(fit: dict[str, Any]) -> dict[str, Any]:
    return {**fit, "params": fit["params"][0], "errors": fit["errors"][0]}


@pytest.mark.parametrize("sy", [1e-12, 1e-10, 1e12])
def test_case_1_tiny_data_do_not_return_the_start(sy: float) -> None:
    x = np.linspace(0, 1, 60)
    y = sy * (2 * x + 1 + 0.02 * _noise(60))
    want, se = _oracle(_line, x, y, [2, 1], [sy, sy], sy)
    for start in ([sy, 0.5 * sy], [0.0, 0.0]):
        _agrees(curve_fit(x, y, _line, start), want, se)
        _agrees(_one(global_curve_fit([(x, y)], _line, ["m", "b"], [], init_guess=[start])),
                want, se)


@pytest.mark.parametrize("sy", [1e6, 1e9])
def test_case_2_a_zero_started_offset_on_large_data(sy: float) -> None:
    x = np.linspace(0, 5, 60)
    y = sy * (_decay(x, np.array([3, 1.2, 0.5])) + 0.02 * _noise(60, 2))
    want, se = _oracle(_decay, x, y, [3, 1.2, 0.5], [sy, 1, sy], sy)
    _agrees(curve_fit(x, y, _decay, [2 * sy, 2, 0], lower=[OPEN, 0, OPEN]), want, se)


def test_case_3_a_tiny_start_above_a_zero_bound_is_a_start() -> None:
    # 2e-9 s used to be moved to 1e-3 s, a million spans off the data.
    x = np.linspace(0, 5e-9, 60)
    y = _decay(x, np.array([3, 1.2e-9, 0.5])) + 0.02 * _noise(60, 2)
    want, se = _oracle(_decay, x, y, [3, 1.2, 0.5], [1, 1e-9, 1], 1.0)
    seen: list[float] = []

    def watched(xx: Arr, p: Arr) -> Arr:
        seen.append(float(p[1]))
        return _decay(xx, p)

    _agrees(curve_fit(x, y, watched, [2, 2e-9, 0], lower=[OPEN, 0, OPEN]), want, se)
    assert max(seen) < 1e-7


def test_case_3_a_tiny_bounded_parameter_on_ordinary_axes() -> None:
    # A magnetic moment in J/T: x and y are of order 1, the parameter is 4.6e-23.
    h, unit = np.linspace(0, 7, 60), 1.380649e-23 * 5

    def tanh_moment(x: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.tanh(p[1] * x / unit), dtype=float)

    y = 2 * np.tanh(4.6e-23 * h / unit) + 0.01 * _noise(60)
    want, se = _oracle(tanh_moment, h, y, [2, 4.6], [1, 1e-23], 1.0)
    for start in (1.5e-23, 3.7e-23, 1e-22):
        out = curve_fit(h, y, tanh_moment, [1.5, start], lower=[0, 0])
        assert np.max(np.abs(out["params"] - want) / se) < 1e-3
        assert_allclose(out["errors"], se, rtol=1e-3)


@pytest.mark.parametrize("base", [1e5, 1e6, 1e8])
def test_case_4_errors_of_a_peak_on_a_large_baseline(base: float) -> None:
    x = np.linspace(-5, 5, 80)
    y = _peak(x, np.array([20, 0.3, 0.8, 0])) + 0.5 * _noise(80)
    want, se = _oracle(_peak, x, y, [20, 0.3, 0.8, 0.01], [1] * 4, 1.0)
    out = curve_fit(x, y + base, _peak, [18, 0.1, 1, base])
    assert np.max(np.abs(out["params"] - want - [0, 0, 0, base]) / se) < 0.01
    assert_allclose(out["errors"], se, rtol=1e-3)
    pair = global_curve_fit([(x, y + base), (x, y)], _peak, ["a", "m", "s", "c"], [],
                            init_guess=[[18, 0.1, 1, base], [18, 0.1, 1, 0.5]])
    assert_allclose(pair["errors"][0], pair["errors"][1], rtol=1e-2)


def test_case_4_errors_of_a_narrow_line_at_a_large_position() -> None:
    # Errors only: that far out the simplex stops near, not at, the optimum, as before.
    u = np.linspace(-5e3, 5e3, 80)
    y = _peak(u, np.array([20, 200, 1e3, 0])) + 0.5 * _noise(80)
    _, se = _oracle(_peak, u, y, [20, 0.2, 1, 0.01], [1, 1e3, 1e3, 1], 1.0)
    out = curve_fit(5e9 + u, y, _peak, [18, 5e9, 1.2e3, 0])
    assert_allclose(out["errors"], se, rtol=0.02)


def test_case_5_parameters_in_very_different_units_have_errors() -> None:
    sx, sy = 1e9, 1e-12
    x = np.linspace(-5, 5, 80) * sx
    unit = [sy, sx, sx, sy]
    y = _peak(x, np.array([4, 0.3, 0.8, 1]) * unit) + 0.02 * sy * _noise(80)
    want, se = _oracle(_peak, x, y, [4, 0.3, 0.8, 1], unit, sy)
    start = list(np.array([3, 0.1, 1.2, 0.5]) * unit)
    out = curve_fit(x, y, _peak, start, lower=[OPEN, OPEN, 0, OPEN])
    _agrees(out, want, se)
    assert np.isfinite(out["errorsHessian"]).all()


def test_case_6_r_squared_of_small_data_agrees_everywhere() -> None:
    x = np.linspace(0, 1, 50)
    s = 1e-10
    y = s * (2 * x + 1 + 0.05 * _noise(50, 1))
    out = curve_fit(x, y, _line, [s, s])
    true = 1 - np.sum(out["residuals"] ** 2) / np.sum((y - y.mean()) ** 2)
    assert_allclose(out["R2"], true, rtol=1e-12)
    assert_allclose(fit_compare(y, out["residuals"], 2)["R2"], true, rtol=1e-12)
    joint = global_curve_fit([(x, y)], _line, ["m", "b"], [], init_guess=[[s, s]])
    assert_allclose(joint["R2"], true, rtol=1e-9)
    # 1e-9 beside data of order 1: its own R2, not one against an eps floor
    mixed = global_fit([(x, y), (x, 1e10 * y)], _line, [s, s], [False, False])
    r = mixed["residuals"][0]
    assert_allclose(mixed["R2"][0], 1 - np.sum(r**2) / np.sum((y - y.mean()) ** 2), rtol=1e-9)


@pytest.mark.parametrize("sy", [1.0, 1e-10, 1e10])
def test_case_7_a_fit_worse_than_a_constant_fails_at_every_scale(sy: float) -> None:
    # Started 200 widths off the data the peak collapses; the R2 < 0 guard was
    # switched off for data of 1e-8 and smaller.
    x = np.linspace(0, 10, 60)
    y = sy * (_peak(x, np.array([5, 5, 0.6, 0])) + 0.02 * _noise(60))

    def bare(xx: Arr, p: Arr) -> Arr:
        return _peak(xx, np.array([p[0], p[1], p[2], 0.0]))

    out = curve_fit(x, y, bare, [sy, 200.0, 0.3])
    assert out["R2"] < 0 and out["exitFlag"] == 0
    assert any("worse than a constant" in w for w in out["warnings"])


@pytest.mark.parametrize("value", [0.0, 0.1, 0.3, 1.1, 1e-12, 1e12])
def test_case_7_constant_data_are_not_a_failed_fit(value: float) -> None:
    out = curve_fit(np.linspace(0, 1, 60), np.full(60, value), _line, [0.0, value])
    assert out["exitFlag"] == 1 and out["warnings"] == []


@pytest.mark.xfail(strict=True, reason="BUG-047: needs its own design, see fit_scaling_design.md")
def test_case_8_inseparable_parameters_are_named() -> None:
    spec, x = FIT_MODELS["ExpDecay1"], np.linspace(0.1, 10, 60)
    y = 0.5 + 3 * np.exp(-x / 2) + 0.01 * _noise(60)
    start = [0.4, 0.1, 2.0, 1.5]
    out = curve_fit(x, y, spec["fcn"], start, lower=spec["lb"], upper=spec["ub"])
    assert out["R2"] > 0.99
    assert out["warnings"]


@pytest.mark.parametrize("s", [1.0, 1e-9, 1e9])
@pytest.mark.parametrize("factor", [1e4, 1e6, 1e8])
def test_case_9_a_start_decades_too_high_converges_as_tightly(s: float, factor: float) -> None:
    x = np.linspace(0.1, 10, 60)
    y = s * (_line(x, np.array([2, 1])) + 0.05 * _noise(60, 1))
    want, se = _oracle(_line, x, y, [2, 1], [s, s], s)
    _agrees(curve_fit(x, y, _line, [2 * s * factor, s * factor]), want, se)


@pytest.mark.parametrize("span", [1.0, 30.0, 3600.0])
def test_case_10_a_line_against_epoch_seconds_has_errors(span: float) -> None:
    u = np.linspace(0, span, 150)
    y = 3 + 2 * u / span + 0.02 * _noise(150, 0)
    want, se = _oracle(_line, u, y, [2, 3], [1 / span, 1], 1.0)
    m = 2.05 / span
    start = [m, 3 - m * 1.7e9]
    out, old = (f(1.7e9 + u, y, _line, start) for f in (curve_fit, old_curve_fit))
    # The solve is untouched, flag included: it can be 0 at the right answer, where the
    # model's own round-off (x is good to 2e-7) exceeds the tolerance on the cost.
    assert np.array_equal(out["params"], old["params"])
    assert (out["exitFlag"], out["nIter"]) == (old["exitFlag"], old["nIter"])
    assert np.isnan(old["errors"]).all()
    assert abs(out["params"][0] - want[0]) < 0.02 * se[0]
    assert_allclose(out["errors"], [se[0], 1.7e9 * se[0]], rtol=1e-3)


@pytest.mark.parametrize("sx", [1e-12, 1e-9, 1.0, 1e9])
def test_case_11_bands_of_a_tiny_parameter(sx: float) -> None:
    x = np.linspace(0, 5, 40) * sx
    y = _decay(x, np.array([3, 1.2 * sx, 0.5])) + 0.02 * _noise(40, 2)
    out = curve_fit(x, y, _decay, [2, 2 * sx, 0], lower=[OPEN, 0, OPEN])
    a, tau, _ = out["params"]
    jac = np.column_stack([np.exp(-x / tau), a * np.exp(-x / tau) * x / tau**2, np.ones(40)])
    half = stats.t.ppf(0.975, 37) * np.sqrt(np.sum((jac @ out["covar"]) * jac, axis=1))
    band = fit_bands(x, _decay, out["params"], out["covar"], 40, 3, mse=out["MSE"])
    assert_allclose(band["ciHi"] - band["yFit"], half, rtol=1e-5)


def test_case_12_a_stalled_tiny_parameter_is_caught(monkeypatch: pytest.MonkeyPatch) -> None:
    # Frozen at 2e-9 by a simplex with no extent along it: a move of 1e-3 (the check's
    # own size) is nowhere near, one of 0.1 % lowers the cost.
    import quantized.calc.fitting as module

    true_simplex = module.initial_simplex

    def frozen(x0: Arr, transformed: Sequence[bool]) -> Arr:
        sim = true_simplex(x0, transformed)
        sim[:, 1] = x0[1]
        return sim

    monkeypatch.setattr(module, "initial_simplex", frozen)
    x = np.linspace(0, 5e-9, 60)
    y = _decay(x, np.array([3, 1.2e-9, 0.5])) + 0.02 * _noise(60, 2)
    out = curve_fit(x, y, _decay, [2, 2e-9, 0])
    assert abs(out["params"][1] - 2e-9) < 1e-20 and out["exitFlag"] == 0
    assert any("parameter 2 never moved from its start value 2e-09" in w for w in out["warnings"])


def test_the_stall_check_also_runs_in_the_callers_units(monkeypatch: pytest.MonkeyPatch) -> None:
    # Were a unit ever far too small, the scaled check would only try moves of 1e-15.
    import quantized.calc.fitting as module

    true_simplex = module.initial_simplex

    def frozen(x0: Arr, transformed: Sequence[bool]) -> Arr:
        sim = true_simplex(x0, transformed)
        sim[:, 1] = x0[1]
        return sim

    monkeypatch.setattr(module, "initial_simplex", frozen)
    monkeypatch.setattr(module, "solver_units",
                        lambda *_a: Units(np.array([1.0, 2.0**-40]), 1.0))
    x = np.linspace(0, 1e6, 50)
    out = curve_fit(x, 1 + 4e-6 * x, _line, [4e-6, 1e-12])
    assert out["exitFlag"] == 0 and "parameter 2 never moved" in out["warnings"][0]


def test_an_intercept_stalled_at_round_off_is_still_flagged() -> None:
    # An intercept started at a round-off value, x up to 1e6.
    x = np.linspace(0, 1e6, 50)
    y = 1 + 4e-6 * x
    for fit in (old_curve_fit, curve_fit):
        out = fit(x, y, _line, [4e-6, 1e-15])
        assert out["exitFlag"] == 0 and "parameter 2 never moved" in out["warnings"][0]


def test_a_distant_bound_keeps_the_callers_units() -> None:
    x, y = np.linspace(0, 1e-9, 30), np.linspace(0, 1, 30)

    def units(lo: float) -> Arr:
        box = np.array([np.inf])
        return solver_units(lambda p: y - x / p[0], np.array([1.1e-9]), np.array([lo]), box,
                            [0], [(x, y, np.ones(30))]).unit

    assert units(0.0)[0] < 1e-8 and units(-np.inf)[0] < 1e-8
    assert units(-1.0)[0] == 1.0
