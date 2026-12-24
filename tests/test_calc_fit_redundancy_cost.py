"""What asking "is this fit redundant?" costs, counted in model evaluations
(load-invariant: no clocks)."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.typing import NDArray

from quantized.calc import fit_degeneracy, fitting, global_curve_fit
from quantized.calc.fit_bootstrap import bootstrap_fit
from quantized.calc.fit_models import FIT_MODELS

Arr = NDArray[np.float64]
X = np.linspace(0.1, 10, 200)


class Counted:
    def __init__(self, fcn: Callable[..., Any]) -> None:
        self.fcn, self.calls = fcn, 0

    def __call__(self, x: Arr, p: Arr) -> Arr:
        self.calls += 1
        return np.asarray(self.fcn(x, p), dtype=float)


def _shifted(x: Arr, p: Arr) -> Arr:
    return np.asarray(p[0] * np.exp(-(x - p[1]) / p[2]) + p[3], dtype=float)


def _decay_data(x: Arr, amp: float, seed: int) -> Arr:
    noise = 0.02 * np.random.default_rng(seed).standard_normal(x.size)
    return _shifted(x, np.array([amp, 0.5, 3.0, 1.0])) + noise


def test_bootstrap_replicates_of_a_redundant_model_are_not_classified(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    asked = Counted(lambda *a, **k: [])
    real = fitting.redundant_parameters

    def classify(*args: Any, **kwargs: Any) -> list[str]:
        asked.calls += 1
        return real(*args, **kwargs)

    monkeypatch.setattr(fitting, "redundant_parameters", classify)
    x = np.linspace(0, 10, 80)
    model = Counted(_shifted)
    bootstrap_fit(x, _decay_data(x, 2.0, 0), model, [1, 0, 1, 0], n_boot=20)
    assert asked.calls == 1  # the base fit only
    # Before the classification existed a replicate took ~312 evaluations.
    assert model.calls <= 21 * 312 * 1.2


def test_a_single_redundant_fit_pays_less_than_its_own_cost_again() -> None:
    spec = FIT_MODELS["ExpDecay1"]
    y = np.asarray(spec["fcn"](X, np.array([0.5, 0, 3, 2.0])), dtype=float)
    y = y + 0.03 * np.random.default_rng(5).standard_normal(X.size)

    def fit(classify: bool) -> tuple[int, dict[str, Any]]:
        model = Counted(spec["fcn"])
        res = fitting.curve_fit(X, y, model, [0.4, 0, 2.5, 1.5], lower=spec["lb"],
                                upper=spec["ub"], classify_redundancy=classify)
        return model.calls, res

    bare, _ = fit(False)
    full, res = fit(True)
    assert res["exitFlag"] == 1 and "cannot be determined" in res["warnings"][0]
    assert full - bare <= 0.6 * bare


def test_a_global_redundant_fit_probes_once(monkeypatch: pytest.MonkeyPatch) -> None:
    x = np.linspace(0.1, 10, 80)
    data = [(x, _decay_data(x, 3 + 0.3 * i, i)) for i in range(3)]
    share = [{"param_name": "t", "datasets": [0, 1, 2]}]

    def fit() -> tuple[int, dict[str, Any]]:
        model = Counted(_shifted)
        res = global_curve_fit.global_curve_fit(
            data, model, ["a", "x0", "t", "y0"], share, init_guess=[[2.5, 0, 2, 0.5]] * 3)
        return model.calls, res

    full, res = fit()
    monkeypatch.setattr(global_curve_fit, "redundant_parameters", lambda *a, **k: ["x"])
    bare, _ = fit()
    assert res["exitFlag"] == 1 and full <= 1.25 * bare


def test_past_the_cap_the_answer_is_not_determined(monkeypatch: pytest.MonkeyPatch) -> None:
    x = np.linspace(0.1, 10, 60)
    y = 2 * x + 1 + 0.05 * np.random.default_rng(2).standard_normal(60)

    def fit() -> dict[str, Any]:
        return fitting.curve_fit(x, y, lambda x, p: (p[0] + p[1]) * x + p[2], [1, 0.5, 0])

    assert fit()["exitFlag"] == 1
    monkeypatch.setattr(fit_degeneracy, "CAP_FLOOR", 1)
    real = fit_degeneracy.at_minimum
    monkeypatch.setattr(fit_degeneracy, "at_minimum",
                        lambda *a, **k: real(*a, **{**k, "budget": 1}))
    assert fit()["exitFlag"] == 0
