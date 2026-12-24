"""How a redundant fit is worded, and what must not be mistaken for one."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.testing import assert_allclose
from numpy.typing import NDArray

from quantized.calc.fit_covariance import UNDETERMINED_WARNING
from quantized.calc.fit_degeneracy import redundancy_warning
from quantized.calc.fit_models import FIT_MODELS
from quantized.calc.fitting import curve_fit
from quantized.calc.global_curve_fit import global_curve_fit

Arr = NDArray[np.float64]
X = np.linspace(0.1, 10, 60)


def _noise(seed: int, n: int = 60) -> Arr:
    return np.asarray(np.random.default_rng(seed).standard_normal(n), dtype=float)


def test_the_warning_says_how_many_to_hold() -> None:
    res = curve_fit(X, 2 * X + 0.05 * _noise(2), lambda x, p: p[0] * p[1] * p[2] * x, [1, 1, 1],
                    param_names=["a", "b", "c"])
    assert res["exitFlag"] == 1
    assert res["warnings"] == [
        "a, b and c cannot be determined separately from these data: hold 2 of them"]


def test_independent_groups_are_warned_separately() -> None:
    res = curve_fit(X, 2 * X + 1 + 0.05 * _noise(2),
                    lambda x, p: (p[0] + p[1]) * x + p[2] + p[3], [1, 0.5, 0.2, 0.1],
                    param_names=["up", "down", "off", "base"])
    assert res["warnings"] == [redundancy_warning(["up", "down"]),
                               redundancy_warning(["off", "base"])]


def test_a_global_fit_names_each_group_once_across_data_sets() -> None:
    y = 2 * X + 1 + 0.05 * _noise(2)
    res = global_curve_fit(
        [(X, y)] * 9, lambda x, p: (p[0] + p[1]) * x + 0 * p[2], ["up", "down", "off"],
        [{"param_name": "off", "datasets": list(range(9))}], init_guess=[[1.0, 0.5, 0]] * 9,
        fixed=[False, False, True], max_iter=200000)
    assert res["warnings"] == [
        "up and down cannot be determined separately from these data in data sets "
        "1, 2, 3, 4, 5, 6 and 3 more: hold one of them in each"]


def test_a_long_list_of_names_is_cut() -> None:
    text = redundancy_warning([f"p{i}" for i in range(12)], 3)
    assert text.startswith("p0, p1, p2, p3, p4, p5 and 6 more cannot be determined")
    assert text.endswith("hold 3 of them")


def _line(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * x + p[1], dtype=float)


@pytest.mark.parametrize("span", [1.0, 0.1])
def test_a_line_against_epoch_seconds_has_ordinary_errors(span: float) -> None:
    u = np.linspace(0, 1, 150)
    y = 3 + 2 * u + 0.02 * _noise(0, 150)
    x = 1.7e9 + span * u
    res = curve_fit(x, y, _line, [0.0, float(y.mean())], param_names=["m", "b"])
    ref = curve_fit(x - 1.7e9, y, _line, [0.0, float(y.mean())])
    assert res["exitFlag"] == 1 and res["warnings"] == []
    assert_allclose(res["params"][0], ref["params"][0], rtol=1e-4)
    assert_allclose(res["errors"][0], ref["errors"][0], rtol=1e-4)
    assert_allclose(res["errors"][1], ref["errors"][0] * 1.7e9, rtol=1e-3)
    joint = global_curve_fit([(x, y)], _line, ["m", "b"], [], init_guess=[[0.0, float(y.mean())]])
    assert joint["warnings"] == [] and joint["exitFlag"] == 1
    assert_allclose(joint["errors"][0][0], ref["errors"][0], rtol=1e-4)


def test_a_redundancy_is_still_found_on_offset_x() -> None:
    u = np.linspace(0, 1, 150)
    y = 3 + 2 * u + 0.02 * _noise(0, 150)
    res = curve_fit(1e6 + u, y, lambda x, p: (p[0] + p[1]) * (x - 1e6) + p[2], [1, 0.5, 0])
    assert "parameter 1 and parameter 2 cannot be determined" in res["warnings"][0]


def test_a_parabola_beyond_double_precision_says_to_subtract_the_offset() -> None:
    u = np.linspace(0, 1, 150)
    y = 3 + 2 * u + u**2 + 0.01 * _noise(0, 150)
    res = curve_fit(1.7e9 + u, y, lambda x, p: p[0] * x**2 + p[1] * x + p[2], [1, 1, 1])
    assert res["exitFlag"] == 0
    assert any("subtract the offset" in w for w in res["warnings"])
    assert not any("cannot be determined" in w for w in res["warnings"])


def test_a_cancelling_pair_running_to_infinity_is_not_determined() -> None:
    spec = FIT_MODELS["ExpGro3"]
    x = np.linspace(0.5, 10, 60)
    y = np.asarray(spec["fcn"](x, 1.2 * np.array(spec["p0"], dtype=float)), dtype=float)
    y = y + 0.02 * np.ptp(y) * _noise(1)
    from quantized.api import fit_model

    res = fit_model("ExpGro3", x, y)
    assert res["exitFlag"] == 0 and UNDETERMINED_WARNING in res["warnings"]
    # the same, however redundant the model is besides
    pair = curve_fit(X, 2 * X + 0.05 * _noise(2), lambda x, p: (p[0] + p[1]) + p[2] * x,
                     [5e7, -5e7, 1], max_iter=1)
    assert not any("cannot be determined" in w for w in pair["warnings"])


@pytest.mark.parametrize("seed", [4, 1, 7])
def test_flat_noise_does_not_decide_whether_a_redundant_fit_converged(seed: int) -> None:
    y = 3 + 0.05 * _noise(seed)
    for fcn, p0 in ((lambda x, p: (p[0] + p[1]) + 0 * x, [1.0, 1.0]),
                    (lambda x, p: p[0] * p[1] + p[2] * x, [1.0, 1.0, 0.0])):
        res = curve_fit(X, y, fcn, p0, param_names=["a", "b", "c"][: len(p0)])
        assert res["exitFlag"] == 1
        assert res["warnings"] == [redundancy_warning(["a", "b"])]
