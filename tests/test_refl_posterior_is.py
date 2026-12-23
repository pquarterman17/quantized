"""Importance sampling about the fit (calc.refl_posterior_is) and its Pareto k (calc.refl_psis)."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest

from quantized.calc import refl_posterior_is as module
from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_posterior_is import _adapted, sample_reflectivity_importance
from quantized.calc.refl_psis import judged_k, psis, systematic_resample


def test_the_tail_shape_of_known_ratios() -> None:
    rng = np.random.default_rng(1)
    # ratios with a Pareto tail of shape k: exp(k * Exp(1))
    for k in (0.2, 1.0):
        got = [psis(k * rng.exponential(size=20_000))[1] for _ in range(5)]
        assert abs(float(np.mean(got)) - k) < 0.12, (k, got)
    w, k = psis(np.zeros(1000))  # the proposal IS the target
    assert np.allclose(w, 1e-3) and not k > 0.5
    w, k = psis(np.array([0.0, -np.inf, 0.0]))
    assert w[1] == 0.0 and np.isclose(w.sum(), 1.0) and k == np.inf
    assert psis(np.full(10, -np.inf))[0].sum() == 0.0


def test_smoothing_and_resampling_keep_the_answer() -> None:
    # a normal target seen through a wider normal proposal: mean 0, variance 1
    rng = np.random.default_rng(2)
    x = 2.0 * rng.standard_normal(40_000)
    w, k = psis(-0.5 * x**2 + 0.5 * (x / 2.0) ** 2)
    assert k < 0.5 and abs(float(w @ x)) < 0.02 and abs(float(w @ x**2) - 1.0) < 0.03
    pool = x[systematic_resample(w, 40_000, rng)]
    assert abs(float(np.var(pool)) - 1.0) < 0.04


BOX = {"L1.thickness": (150.0, 300.0), "L1.sld": (3e-6, 5e-6), "L1.roughness": (0.0, 12.0)}


def _problem(truth: dict[str, float], seed: int = 3) -> tuple[list[dict[str, Any]], list[Any]]:
    def model(vary: bool) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = [{"name": "L0.sld", "value": 0.0}]
        out += [{"name": n, "value": truth[n], "vary": vary, "min": lo, "max": hi}
                for n, (lo, hi) in BOX.items()]
        return out + [{"name": "L2.sld", "value": 2.07e-6}]

    q = np.linspace(0.01, 0.2, 60)
    ch = [{"q": q.tolist(), "r": [1.0] * 60, "dr": [1.0] * 60, "resolution": 0.02}]
    r = np.array(evaluate_reflectivity(model(False), ch)["curves"][0]["model"])
    sig = 0.04 * r + 1e-7
    ch[0]["r"] = (r + np.random.default_rng(seed).normal(0, sig)).tolist()
    ch[0]["dr"] = sig.tolist()
    fit = fit_reflectivity(model(True), ch)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    return [{**p, "value": got[p["name"]]} for p in model(True)], ch


def test_the_result_has_dreams_shape_and_is_reproducible() -> None:
    params, ch = _problem({"L1.thickness": 210.0, "L1.sld": 4e-6, "L1.roughness": 5.0})
    out = sample_reflectivity_importance(params, ch, seed=1, band_draws=10)
    cv = out["convergence"]
    assert out["method"] == "importance" and cv["state"] == "good" and cv["converged"]
    assert cv["pareto_k"] < 0.7 and cv["ess"] > 1000 and cv["end_error95_max"] < 0.05
    assert {"parameters", "correlation", "r_bands", "sld_bands", "map_chi2"} <= set(out)
    p = out["parameters"][0]
    assert p["rhat"] is None and p["interval95"][0] < p["median"] < p["interval95"][1]
    again = sample_reflectivity_importance(params, ch, seed=1, band_draws=10)
    assert again["parameters"] == out["parameters"]


def test_a_value_at_its_limit_is_cut_there() -> None:
    params, ch = _problem({"L1.thickness": 210.0, "L1.sld": 4e-6, "L1.roughness": 0.0})
    out = sample_reflectivity_importance(params, ch, seed=1, band_draws=10)
    rough = {p["name"]: p for p in out["parameters"]}["L1.roughness"]
    assert rough["interval95"][0] >= 0.0 and rough["at_bound"]
    assert out["convergence"]["state"] != "unreliable"


def test_abort_deadline_and_a_posterior_it_cannot_describe() -> None:
    params, ch = _problem({"L1.thickness": 210.0, "L1.sld": 4e-6, "L1.roughness": 5.0})
    with pytest.raises(DreamCancelled):
        sample_reflectivity_importance(params, ch, seed=1, abort_check=lambda: True)
    with pytest.raises(ValueError, match="does not describe"):
        sample_reflectivity_importance(params, ch, seed=1, deadline_s=0.0, starts=1,
                                       fallback=False)
    # started far from the posterior with almost no draws: it must not pretend to an answer
    far = [{**p, "value": 280.0} if p["name"] == "L1.thickness" else p for p in params]
    out = sample_reflectivity_importance(far, ch, seed=1, samples=500, starts=1, band_draws=10,
                                         dream={"samples": 600, "burn": 20, "pop": 2})
    if out["method"] == "importance":  # it walked there: then the answer must be right
        got = {p["name"]: p for p in out["parameters"]}["L1.thickness"]
        assert abs(got["median"] - 210.0) < 10.0
    else:
        assert out["fallback"].startswith("importance sampling about the fit")
        assert out["warnings"][0].startswith("importance sampling")


def test_adaptation_walks_to_the_weight_whatever_its_scale() -> None:
    # log weights are -chi2 / 2: of any size. A top taken from 0 lost every weight
    rng = np.random.default_rng(4)
    xs = rng.random((2000, 2))
    lw = -0.5 * np.sum(((xs - [0.7, 0.3]) / 0.05) ** 2, axis=1) - 20_000.0
    comp = _adapted(xs, lw, 0.01 * np.eye(2))
    assert np.allclose(comp.mean, [0.7, 0.3], atol=0.02)
    assert np.all(np.sqrt(np.diag(comp.chol @ comp.chol.T)) < 0.12)


def test_an_abort_during_the_search_for_other_solutions_is_a_cancel() -> None:
    params, ch = _problem({"L1.thickness": 210.0, "L1.sld": 4e-6, "L1.roughness": 5.0})
    calls = [0]

    def later() -> bool:
        calls[0] += 1
        return calls[0] > 1  # past the first look: inside the multistart

    with pytest.raises(DreamCancelled):
        sample_reflectivity_importance(params, ch, seed=1, abort_check=later)


def test_a_step_in_nearly_equal_weights_is_not_a_heavy_tail() -> None:
    # most weights equal, the top few hundred fanning out to three times that and no further:
    # the shape measured on a one-film posterior the proposal matched (k 1.3, ESS 7000 of 10000)
    rng = np.random.default_rng(5)
    top = np.interp(np.arange(301), [0, 10, 50, 100, 200, 300],
                    [0.0, -0.259, -0.583, -0.848, -1.079, -1.103])
    w_true = np.exp(np.concatenate([top, -1.103 - 0.3 * rng.random(9709)]))
    w, k = psis(np.log(w_true))
    assert k > 0.7 and judged_k(w, k) <= 0.0
    heavy, kh = psis(1.0 * rng.exponential(size=10_000))
    assert judged_k(heavy, kh) == kh
    assert judged_k(np.zeros(3), math.inf) == math.inf


def test_a_refusal_leaves_the_fallback_its_half_of_the_time(
        monkeypatch: pytest.MonkeyPatch) -> None:
    params, ch = _problem({"L1.thickness": 210.0, "L1.sld": 4e-6, "L1.roughness": 5.0})
    seen: dict[str, Any] = {}

    def nuts(_p: Any, _c: Any, **kw: Any) -> dict[str, Any]:
        seen.update(kw)
        return {"method": "nuts", "warnings": [], "convergence": {}}

    real = module.weighted_verdict

    def refuse(*a: Any) -> Any:
        got = real(*a)
        got.state = "unreliable"
        return got

    monkeypatch.setattr(module, "weighted_verdict", refuse)
    monkeypatch.setattr(module, "sample_reflectivity_nuts", nuts)
    out = sample_reflectivity_importance(params, ch, seed=1, samples=10**6, deadline_s=20.0)
    assert out["method"] == "nuts" and out["fallback"].startswith("importance sampling")
    assert 8.0 < seen["deadline_s"] <= 20.0
