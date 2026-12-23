"""The fit that uses the exact Jacobian: what it keeps from the old solver and what it reports.

Deadline, abort, best point seen, evaluation counts, the fallback to differences, and the
polishing paths built on the fit (several starts, the fringe seed, the global search) all run
through ``fit_reflectivity`` and so through the exact Jacobian."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc import refl_grad_model
from quantized.calc._bounded_lsq import FitAborted
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _model(start: float = 1.0) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    truth = [_p("L0.sld", 0.0), _p("L1.thickness", 220.0), _p("L1.sld", 4e-6),
             _p("L1.roughness", 5.0), _p("L2.thickness", 80.0), _p("L2.sld", 6e-6),
             _p("L2.roughness", 4.0), _p("L3.sld", 2.07e-6), _p("L3.roughness", 3.0)]
    q = np.linspace(0.01, 0.25, 100)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02}]
    m = np.array(evaluate_reflectivity(truth, ch)["curves"][0]["model"])
    rng = np.random.default_rng(1)
    ch[0]["dr"] = (0.04 * m).tolist()
    ch[0]["r"] = (m + rng.normal(0, 0.04 * m)).tolist()
    free = {"L1.thickness": (150, 300), "L1.sld": (2e-6, 6e-6), "L1.roughness": (0, 12),
            "L2.thickness": (40, 140), "L2.sld": (3e-6, 9e-6)}
    start_p = []
    for p in truth:
        if p["name"] in free:
            lo, hi = free[p["name"]]
            p = {**p, "vary": True, "min": lo, "max": hi,
                 "value": float(np.clip(p["value"] + 0.08 * start * (hi - lo), lo, hi))}
        start_p.append(p)
    return start_p, ch


def test_abort_and_deadline_are_honoured_by_the_exact_jacobian() -> None:
    p, ch = _model()
    with pytest.raises(FitAborted):
        fit_reflectivity(p, ch, abort_check=lambda: True)
    out = fit_reflectivity(p, ch, deadline_s=0.0)
    assert out["success"] is False and any("time limit" in w for w in out["warnings"])
    assert out["chi2"] > 0  # the best point seen is reported


def test_abort_between_jacobians_stops_the_fit() -> None:
    p, ch = _model()
    calls = {"n": 0}

    def stop_late() -> bool:
        calls["n"] += 1
        return calls["n"] > 6

    with pytest.raises(FitAborted):
        fit_reflectivity(p, ch, abort_check=stop_late)


def test_evaluations_are_counted_and_the_exact_jacobians_are_named() -> None:
    p, ch = _model()
    seen: list[int] = []
    new = fit_reflectivity(p, ch, on_evaluation=seen.append)
    old = fit_reflectivity(p, ch, gradient=False)
    assert seen and max(seen) <= new["n_evaluations"]
    assert new["n_jacobians"] >= 1 and old["n_jacobians"] == 0
    # exact: the evaluations are the residual calls alone; old: they include n_free per Jacobian
    assert new["n_evaluations"] < old["n_evaluations"] / 2
    assert new["gradient"]["method"] == "exact" and old["gradient"]["differenced"] == {}


def test_a_failing_exact_path_falls_back_to_differences_and_says_so(
        monkeypatch: pytest.MonkeyPatch) -> None:
    p, ch = _model()

    def boom(self: Any, x: Any) -> Any:
        raise ValueError("no derivative here")

    monkeypatch.setattr(refl_grad_model.GradModel, "jacobian", boom)
    out = fit_reflectivity(p, ch)
    ref = fit_reflectivity(p, ch, gradient=False)
    assert out["gradient"]["method"] == "mixed"
    assert any("finite differences were used" in w for w in out["warnings"])
    assert out["chi2"] == pytest.approx(ref["chi2"], rel=1e-3)
    assert out["n_evaluations"] > out["n_jacobians"]  # the differences were counted


def test_a_non_finite_derivative_is_never_passed_on(monkeypatch: pytest.MonkeyPatch) -> None:
    p, ch = _model()
    real = refl_grad_model.GradModel.jacobian

    def nan_once(self: Any, x: Any) -> Any:
        models, jacs = real(self, x)
        jacs[0][0, 0] = np.nan
        return models, jacs

    monkeypatch.setattr(refl_grad_model.GradModel, "jacobian", nan_once)
    out = fit_reflectivity(p, ch)
    assert out["gradient"]["method"] == "mixed"
    assert all(np.isfinite(x["value"]) for x in out["parameters"])


def test_several_starts_and_the_global_search_polish_use_it_and_agree() -> None:
    from quantized.calc.refl_strategy import global_search_fit

    p, ch = _model(start=1.5)
    out = global_search_fit(p, ch, budget_s=3.0, seed=3)
    old = fit_reflectivity(p, ch, gradient=False)
    assert out["chi2"] <= old["chi2"] * (1 + 1e-3) + 1e-9


def test_a_small_spin_matrix_model_is_differenced_by_default_and_exact_on_request() -> None:
    """Few free values on the spin matrix engine cost less to difference (measured): the rule
    reads the model's shape only, and says so; asking for the exact one gets it."""
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 200.0, vary=True, min=100.0, max=300.0),
         _p("L1.sld", 4e-6), _p("L1.roughness", 4.0), _p("L1.msld", 1.5e-6),
         _p("L1.mangle", 40.0, vary=True, min=0.0, max=90.0), _p("L2.sld", 2.07e-6),
         _p("L2.roughness", 3.0)]
    q = np.linspace(0.01, 0.12, 40)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "spin": s}
          for s in ("+", "+-", "-+", "-")]
    ev = evaluate_reflectivity(p, ch)["curves"]
    ch = [{**c, "r": cur["model"], "dr": (0.05 * np.array(cur["model"]) + 1e-9).tolist()}
          for c, cur in zip(ch, ev, strict=True)]
    auto = fit_reflectivity(p, ch, max_nfev=30)
    assert auto["gradient"]["method"] == "finite_difference"
    assert "spin matrix" in auto["gradient"]["reason"] and auto["n_jacobians"] == 0
    forced = fit_reflectivity(p, ch, max_nfev=30, gradient=True)
    assert forced["gradient"]["method"] == "exact" and forced["n_jacobians"] >= 1
