"""When a fit must not be reported as converged, and how far it must converge."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray

from quantized.calc import fit_scan
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_covariance import (
    RANK_TOL,
    UNDETERMINED_WARNING,
    rank_deficient,
    residual_jacobian,
)
from quantized.calc.fit_degeneracy import redundancy_warning
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fit_polish import polish
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

Arr = NDArray[np.float64]
X = np.linspace(0.1, 10, 60)


def _noise(seed: int) -> Arr:
    return np.asarray(0.05 * np.random.default_rng(seed).standard_normal(X.size), dtype=float)


def _saturation(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x / (p[1] + x) + p[2], dtype=float)


def test_a_start_decades_above_the_optimum_converges_as_far_as_a_near_one() -> None:
    y = 5 * X / (2 + X) + 1 + _noise(1)
    near = curve_fit(X, y, _saturation, [5, 2, 1])
    for p0 in ([43190.036, 1.425, 0.8485], [6.05e5, 1.425, 0.8485], [3.0, 1.0, 1e6]):
        far = curve_fit(X, y, _saturation, p0)
        assert far["exitFlag"] == 1
        assert_allclose(far["params"], near["params"], rtol=1e-7)
    joint = global_curve_fit(
        [(X, y)], _saturation, ["a", "b", "c"], [], init_guess=[[43190.036, 1.425, 0.8485]]
    )
    assert_allclose(joint["params"][0], near["params"], rtol=1e-7)


def _decay(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-x / p[1]) + p[2], dtype=float)


DECAY = 3 * np.exp(-X / 2) + 0.5 + _noise(3)


def test_rank_deficiency_is_the_normalised_singular_value_ratio() -> None:
    a, b = X, X**2
    assert not rank_deficient(np.column_stack([a, 1e-30 * b]))  # units alone are not it
    assert rank_deficient(np.column_stack([a, 0 * b]))
    assert rank_deficient(np.column_stack([a, a + 0.01 * RANK_TOL * b / 10]))
    assert not rank_deficient(np.column_stack([a, a + 1e4 * RANK_TOL * b / 10]))


def test_polish_does_not_step_out_of_a_rank_deficient_point() -> None:
    # tau so short that only the first sample feels it: a step would send a to
    # ~1e12 to fit that sample exactly.
    start = np.array([-0.0044, 0.0037, 1.0864893])
    free, inf = [0, 1, 2], np.full(3, np.inf)
    out = polish(lambda p: DECAY - _decay(X, p), start, free, -inf, inf, 10.0)
    assert np.array_equal(out, start)


def test_polish_does_not_step_onto_a_rank_deficient_point() -> None:
    # The full Gauss-Newton step from [1, 1] wants p1 = -0.5, where max(p1, 0)
    # leaves p1's column dead and the cost is still lower than at the start.
    x = np.linspace(1.0, 2.0, 20)

    def resid(p: Arr) -> Arr:
        return np.asarray(2 * x - 0.5 * x**2 - (p[0] * x + max(p[1], 0.0) * x**2), dtype=float)

    inf = np.array([np.inf, np.inf])
    out = polish(resid, np.array([1.0, 1.0]), [0, 1], -inf, inf, 10.0)
    assert not np.array_equal(out, [1.0, 1.0])  # it did step
    assert out[1] > 0 and not rank_deficient(residual_jacobian(resid, out, [0, 1], -inf, inf))


@pytest.mark.parametrize("p0", [[0, 1, 0.1], [1e-5, 1, 0.1], [1e-3, 1, 0.1], [0, 1, 0]])
def test_a_collapsed_decay_is_not_reported_as_converged(p0: list[float]) -> None:
    res = curve_fit(X, DECAY, _decay, p0)
    assert res["exitFlag"] == 0 and UNDETERMINED_WARNING in res["warnings"]
    assert abs(res["params"][0]) < 1e6


def test_a_runaway_power_law_valley_is_not_reported_as_converged() -> None:
    def power(x: Arr, p: Arr) -> Arr:
        return np.asarray(p[0] * x ** p[1] + p[2], dtype=float)

    y = 2 * X**1.5 + 1 + _noise(1)
    res = curve_fit(X, y, power, [1.652572, 0.0, 1.356698])
    assert res["R2"] < 0.7 and res["exitFlag"] == 0
    assert res["warnings"] == [UNDETERMINED_WARNING]
    joint = global_curve_fit(
        [(X, y)], power, ["a", "b", "c"], [], init_guess=[[1.652572, 0.0, 1.356698]]
    )
    assert joint["exitFlag"] == 0 and UNDETERMINED_WARNING in joint["warnings"]


def _redundant(x: Arr, p: Arr) -> Arr:
    return np.asarray((p[0] + p[1]) * x + p[2], dtype=float)


def test_redundant_parameters_stay_converged_and_are_named() -> None:
    y = 2 * X + 1 + _noise(2)
    for calc_errors in (True, False):
        res = curve_fit(X, y, _redundant, [1.0, 0.5, 0], calc_errors=calc_errors,
                        param_names=["up", "down", "off"])
        assert res["exitFlag"] == 1
        assert res["warnings"] == [redundancy_warning(["up", "down"])]
    full = curve_fit(X, y, _redundant, [1.0, 0.5, 0])
    line = curve_fit(X, y, lambda x, p: p[0] * x + p[1], [1.0, 0])
    assert np.isnan(full["errors"][:2]).all() and np.isnan(full["errorsHessian"][:2]).all()
    # the determined parameter keeps the error it has in the non-redundant model
    assert_allclose(full["errors"][2], line["errors"][1] * np.sqrt(58 / 57), rtol=1e-4)
    held = curve_fit(X, y, _redundant, [1.0, 0.5, 0], fixed=[False, True, False])
    assert held["exitFlag"] == 1 and held["warnings"] == []


def test_a_shifted_exponential_with_default_settings_is_converged_and_names_x0() -> None:
    names = FIT_MODELS["ExpDecay1"]["paramNames"]
    x = np.linspace(0.1, 10, 60)
    y = 0.5 + 3 * np.exp(-x / 2) + 0.01 * np.random.default_rng(4).standard_normal(60)
    res = curve_fit(x, y, FIT_MODELS["ExpDecay1"]["fcn"],
                    auto_guess("ExpDecay1", x, y), lower=FIT_MODELS["ExpDecay1"]["lb"],
                    upper=FIT_MODELS["ExpDecay1"]["ub"], param_names=names)
    x0, amp = names.index("x0"), names.index("A1")
    assert res["exitFlag"] == 1 and res["R2"] > 0.99
    assert res["warnings"] == [redundancy_warning(["x0", "A1"])]
    assert np.isnan(res["errors"][[x0, amp]]).all()
    assert np.isfinite(np.delete(res["errors"], [x0, amp])).all()


def test_a_redundant_global_fit_is_converged_and_names_the_data_set() -> None:
    y = 2 * X + 1 + _noise(2)
    res = global_curve_fit([(X, y), (X, y + 1)], _redundant, ["up", "down", "off"],
                           [{"param_name": "up", "datasets": [0, 1]}],
                           init_guess=[[1.0, 0.5, 0]] * 2)
    assert res["exitFlag"] == 1
    assert "up, down (data set 1) and down (data set 2)" in res["warnings"][0]
    assert np.isfinite(res["errors"][0][2]) and np.isnan(res["errors"][0][0])


def test_coinciding_peaks_are_not_a_redundancy() -> None:
    def peaks(x: Arr, p: Arr) -> Arr:
        return np.asarray(
            p[0] * np.exp(-((x - p[1]) ** 2)) + p[2] * np.exp(-((x - p[3]) ** 2)), dtype=float
        )

    y = peaks(X, np.array([4.0, 3.0, 2.0, 7.0])) + _noise(6)
    res = curve_fit(X, y, peaks, [2.0, 3.0, 2.0, 3.0])
    assert res["exitFlag"] == 0 and UNDETERMINED_WARNING in res["warnings"]


def test_a_scan_lists_an_undetermined_candidate_instead_of_calling_it_slow(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def undetermined(*args: object, **kwargs: object) -> dict[str, object]:
        res = curve_fit(*args, **kwargs)  # type: ignore[arg-type]
        return {**res, "exitFlag": 0, "warnings": [UNDETERMINED_WARNING]}

    monkeypatch.setattr(fit_scan, "curve_fit", undetermined)
    result, _ = fit_scan._registry_runner("Linear", X, 2 * X + _noise(2), None, 600)
    assert result["exitFlag"] == 0
