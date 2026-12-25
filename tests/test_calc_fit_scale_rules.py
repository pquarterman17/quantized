"""The rules of the unit-independent fit one by one (docs/fit_scaling_design.md)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.typing import NDArray

from _frozen_fit_engine.fitting import curve_fit as old_curve_fit
from quantized.calc import fit_difference
from quantized.calc.fit_difference import (
    _broken,
    band_jacobian,
    baseline_steps,
    whitened_hessian_covariance,
)
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_scaling import _probe_unit, is_ordinary, solver_units
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

Arr = NDArray[np.float64]
X = np.linspace(0, 10, 50)
ONE = np.ones(50)
OPEN = np.full(4, np.inf)


def _peak(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-0.5 * ((x - p[1]) / p[2]) ** 2) + p[3], dtype=float)


def _units(x: Arr, y: Arr, start: list[float], lower: Arr, fcn: Callable[..., Arr] = _peak) -> Arr:
    return solver_units(lambda p: y - fcn(x, p), np.array(start, dtype=float), lower,
                        np.full(len(start), np.inf), range(len(start)), [(x, y, ONE)]).unit


def test_an_ordinary_axis_ends_at_two_to_the_17() -> None:
    y = X + 1
    assert is_ordinary(X * 2.0**17 / 10, y, ONE)
    assert not is_ordinary(X * 2.0**17 / 9.9, y, ONE)


def test_the_unit_of_a_position_is_its_width_not_its_size() -> None:
    x = 1e7 + 1e3 * X
    y = _peak(x, np.array([3, 1e7 + 5e3, 500, 1]))
    unit = _units(x, y, [3, 1e7 + 5e3, 500, 1], -OPEN)
    assert 30 < unit[1] < 5e3


def test_the_start_limits_the_unit_of_a_nonlinear_parameter() -> None:
    y = 1e-6 * _peak(X, np.array([3, 5, 1, 1]))
    unit = _units(X, y, [3e-9, 5, 1, 1e-6], -OPEN)  # hardly any amplitude: any change counts little
    assert np.all(unit[1:3] <= 4)


def test_a_wrong_amplitude_does_not_shrink_the_unit_of_a_bounded_width() -> None:
    x, lower = 1e6 * X, np.array([0, -np.inf, 0, -np.inf])
    y = _peak(x, np.array([3, 5e6, 1e6, 1]))
    good, high = (_units(x, y, [a, 5e6, 1e6, 1], lower)[2] for a in (3, 3e4))
    assert good / 8 <= high <= 8 * good


def test_linear_means_linear() -> None:
    def ask(curved: float) -> bool:
        def resid(p: Arr) -> Arr:
            return np.asarray(p[0] * X * (1 + curved * p[0]), dtype=float)

        p = np.array([1.0])
        size = float(np.linalg.norm(X))
        got = _probe_unit(resid, p, 0, -np.inf, np.inf, resid(p), size, size, 1.0, lambda c: c)
        assert got is not None
        return got[1]

    assert ask(0) and not ask(1e-4)


@pytest.mark.parametrize("bounded", [False, True])
@pytest.mark.parametrize(("ms", "mu", "chi"), [(8e5, 1.5, 2e3), (3e5, 3.0, 0.0)])
def test_a_start_not_in_the_units_of_the_data_is_solved_as_before(
    ms: float, mu: float, chi: float, bounded: bool
) -> None:
    # M in A/m against the field in T, from the start the app itself proposes.
    spec = FIT_MODELS["Langevin + Background"]
    x = np.linspace(-9, 9, 73)
    box = {"lower": spec["lb"], "upper": spec["ub"]} if bounded else {}
    for seed in range(4):
        y = spec["fcn"](x, np.array([ms, mu, chi]))
        y = y + 0.01 * np.ptp(y) * np.random.default_rng(seed).standard_normal(73)
        out, old = (f(x, y, spec["fcn"], spec["p0"], **box) for f in (curve_fit, old_curve_fit))
        assert np.array_equal(out["params"], old["params"])
        assert out["exitFlag"] == old["exitFlag"]


@pytest.mark.parametrize("sy", [1e6, 1e9])
def test_a_cubic_from_ones_on_large_data(sy: float) -> None:
    def cubic(x: Arr, p: Arr) -> Arr:
        return np.asarray(((p[0] * x + p[1]) * x + p[2]) * x + p[3], dtype=float)

    y = sy * (cubic(X, np.array([0.01, -0.2, 1, 2])) + 0.01 * np.random.default_rng(0)
              .standard_normal(50))
    out, old = (f(X, y, cubic, [1, 1, 1, 1]) for f in (curve_fit, old_curve_fit))
    assert np.array_equal(out["params"], old["params"])


def test_an_overflowing_logarithm_is_a_wall_on_scaled_data_only() -> None:
    def endless(x: Arr, p: Arr) -> Arr:  # better and better as p grows
        return np.asarray(p[1] * (x + 1 / (1 + np.log1p(1e6 * p[0]))), dtype=float)

    def fit(sy: float) -> Any:
        return curve_fit(X, sy * X, endless, [1e-6, sy], lower=[0, -np.inf], fixed=[False, True])

    with pytest.raises(OverflowError):
        fit(1.0)
    assert np.isfinite(fit(1e-6)["params"]).all()
    joint = global_curve_fit([(X, 1e-6 * X)], endless, ["a", "b"], [], init_guess=[[1e-6, 1e-6]],
                             lower=[0, -np.inf], fixed=[False, True])
    assert np.isfinite(joint["params"][0]).all()


def test_the_search_for_a_step_ends_on_a_nan_parameter() -> None:
    calls = [0]

    def model(p: Arr) -> Arr:
        calls[0] += 1
        assert calls[0] < 200, "the search does not end"
        return _peak(X, p)

    p = np.array([3, 5, np.nan, 1])
    band_jacobian(model, X, p, np.ones(4), X, np.full(4, 0.1), np.ones((50, 4)))


def test_a_singular_matrix_is_no_hessian(monkeypatch: pytest.MonkeyPatch) -> None:
    def ask() -> Arr | None:
        return whitened_hessian_covariance(
            lambda p: 1 + float(p @ p), np.zeros(2), np.eye(2), 1.0, [False, False])

    assert ask() is not None

    def singular(_: Arr) -> Arr:
        raise np.linalg.LinAlgError

    monkeypatch.setattr(fit_difference.np.linalg, "inv", singular)
    assert ask() is None


def test_steps_across_a_jump_and_a_kink_are_told_from_a_smooth_model() -> None:
    assert _broken([(1.0, 1.0), (1.0, 1.0), (0.5, 1e-6)])  # the step left the jump behind
    assert _broken([(1.0, 1.0), (1.0, 1 / 8)])  # kink: the effect falls, the bend stays
    assert not _broken([(1.0, 1.0), (1 / 8, 1 / 8), (1 / 64, 1 / 64)])


def test_a_band_step_grows_only_as_far_as_round_off_asks() -> None:
    p, sigma = np.array([3, 100, 5e4]), np.array([4.0, 200, 4])

    def model(q: Arr) -> Arr:
        return np.asarray(q[0] * np.exp(-X / q[1]) + q[2], dtype=float)

    old = np.maximum(np.abs(p) * 1e-7, 1e-10)
    steps = baseline_steps(model, p, sigma, model(p), old)
    assert old[1] < steps[1] < sigma[1] / 1024 / 4
    y = model(p)
    moved = np.linalg.norm(model(p + [0, steps[1], 0]) - y)
    best = np.sqrt(np.finfo(float).eps * np.linalg.norm(y) * np.linalg.norm(y - y.mean()))
    assert best / 2 <= moved < 3 * best
    assert np.array_equal(baseline_steps(model, p - [0, 0, 5e4], sigma, model(p) - 5e4, old), old)


@pytest.mark.parametrize("chi", [-1e-5, -0.02])
def test_one_small_start_does_not_switch_the_units_off(chi: float) -> None:
    def loop(h: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * np.tanh(h / p[1]) + p[2] * h + p[3], dtype=float)

    h = np.linspace(-1e6, 1e6, 81)
    truth = np.array([4.8e5, 2e5, chi, 4800])
    for seed in range(6):
        noise = 1e4 * np.random.default_rng(seed).standard_normal(81)
        y = loop(h, truth) + noise
        best = curve_fit(h, y, loop, list(truth))
        out = curve_fit(h, y, loop, [4e5, 2.5e5, -1e-5, 0])
        assert out["exitFlag"] == 1
        assert out["chiSq"] < 1.001 * best["chiSq"]
