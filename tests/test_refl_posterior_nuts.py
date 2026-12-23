"""The NUTS posterior of a reflectivity fit: shape, honesty, fallbacks."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from quantized.calc.dream_seed import DreamCancelled
from quantized.calc.refl_dream import _Setup
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_grad import GradientObjective
from quantized.calc.refl_posterior_nuts import _Target, sample_reflectivity_nuts


def _p(name: str, v: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": v, **kw}


def _film(seed: int = 1, q1: float = 0.2) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    truth = [_p("L0.sld", 0.0), _p("L1.thickness", 220.0, vary=True, min=150.0, max=300.0),
             _p("L1.sld", 4e-6, vary=True, min=3e-6, max=5e-6),
             _p("L1.roughness", 5.0, vary=True, min=0.0, max=12.0),
             _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0), _p("scale", 1.0)]
    q = np.linspace(0.01, q1, 70)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size}]
    m = np.array(evaluate_reflectivity([{**p, "vary": False} for p in truth], ch)
                 ["curves"][0]["model"])
    sig = 0.04 * m + 1e-7
    ch[0]["r"] = (m + np.random.default_rng(seed).normal(0, sig)).tolist()
    ch[0]["dr"] = sig.tolist()
    fit = fit_reflectivity(truth, ch)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    return [{**p, "value": got[p["name"]]} for p in truth], ch


def test_the_result_has_dreams_shape_and_the_diagnostics_dream_lacks() -> None:
    pars, ch = _film()
    out = sample_reflectivity_nuts(pars, ch, chains=4, warmup=200, draws=300, seed=3,
                                   band_draws=15, starts=1)
    assert out["method"] == "nuts"
    assert {"parameters", "free", "correlation", "map_chi2", "start_chi2", "n_points",
            "convergence", "r_bands", "sld_bands", "warnings"} <= set(out)
    p = out["parameters"][0]
    assert {"name", "median", "interval68", "interval95", "map", "rhat", "rhat_flag",
            "at_bound", "ess_bulk", "ess_tail"} <= set(p)
    cv = out["convergence"]
    assert {"converged", "rhat_max", "divergences", "bfmi_min", "ess_bulk_min", "ess_tail_min",
            "step_sizes", "n_chains", "n_draws"} <= set(cv)
    assert cv["n_draws"] == 4 * 300 and cv["reproducible"] is True
    for q in out["parameters"]:  # intervals are ordered and hold the median
        assert q["interval95"][0] <= q["interval68"][0] <= q["median"] <= q["interval68"][1] \
            <= q["interval95"][1]
    again = sample_reflectivity_nuts(pars, ch, chains=4, warmup=200, draws=300, seed=3,
                                     band_draws=15, starts=1)
    assert [q["median"] for q in again["parameters"]] == [q["median"] for q in out["parameters"]]


def test_both_transforms_have_the_right_gradient() -> None:
    pars, ch = _film()
    s = _Setup(pars, ch, None, "dr", 10**6, 0, 1, 1, 10, None, None)
    go = GradientObjective.from_parts(s.params, s.chans, s.masks, s.stack, "dr")
    x = np.clip(s.x0, 0.1, 0.9)
    r, jac = go.residuals_and_jacobian(x)
    sd = np.sqrt(np.diag(np.linalg.pinv(jac.T @ jac)))
    for mode, z in (("reflect", x), ("logit", np.log(x / (1 - x)))):
        t = _Target(go, mode)
        _lp, g = t(z)
        for k in range(z.size):
            h = np.zeros_like(z)
            h[k] = 0.01 * sd[k] * (1.0 if mode == "reflect" else 1.0 / (x[k] * (1 - x[k])))
            fd = (t(z + h)[0] - t(z - h)[0]) / (2 * h[k])
            assert g[k] == pytest.approx(fd, rel=2e-2, abs=1e-3 * max(abs(g).max(), 1.0)), (mode, k)


def test_a_model_without_an_exact_gradient_is_sampled_by_dream_with_the_reason() -> None:
    pars, ch = _film()
    ch[0]["wavelength"] = 4.75
    ch[0]["angular_divergence"] = 0.02
    pars = pars + [_p("sample_broadening", 0.0, vary=True, min=0.0, max=0.3)]
    out = sample_reflectivity_nuts(pars, ch, band_draws=10,
                                   dream={"samples": 400, "burn": 5, "pop": 2})
    assert out["method"] == "dream" and "sample_broadening" in out["fallback"]
    assert out["warnings"][0].startswith("the gradient sampler was not used")


def test_abort_and_deadline() -> None:
    pars, ch = _film()
    with pytest.raises(DreamCancelled):
        sample_reflectivity_nuts(pars, ch, warmup=50, draws=50, abort_check=lambda: True,
                                 starts=1)
    with pytest.raises(ValueError, match="time limit"):
        sample_reflectivity_nuts(pars, ch, warmup=50, draws=50, deadline_s=0.0, starts=1)
    out = sample_reflectivity_nuts(pars, ch, warmup=40, draws=3000, deadline_s=6.0, starts=1,
                                   band_draws=10)
    assert out["convergence"]["converged"] is False
    assert out["convergence"]["stopped"] == "deadline"
    assert any("time limit" in w for w in out["warnings"])


def test_a_misfit_is_not_given_to_a_gradient_sampler() -> None:
    """Errors 10 times too small: the posterior is that of a misfit, sharp and far from Gaussian,
    where NUTS needs hundreds of gradient steps per draw (real files, reduced chi-squared 80)."""
    pars, ch = _film()
    ch[0]["dr"] = (np.array(ch[0]["dr"]) * 0.1).tolist()
    out = sample_reflectivity_nuts(pars, ch, band_draws=10,
                                   dream={"samples": 400, "burn": 5, "pop": 2})
    assert out["method"] == "dream" and "reduced chi-squared" in out["fallback"]


def test_two_separate_solutions_are_reported_and_never_averaged_into_one_answer() -> None:
    """Two stacks that can trade places (share f and 1 - f): the posterior has two equal modes.
    Chains started on both do not agree, R-hat says so, and the result recommends DREAM."""
    def model(a: float, b: float, f: float, vary: bool = True) -> list[dict[str, Any]]:
        lim = {"vary": vary, "min": 3e-6, "max": 5e-6}
        return [_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", a, **lim),
                _p("L1.roughness", 3.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
                _p("B.L0.sld", 0.0), _p("B.L1.thickness", 200.0), _p("B.L1.sld", b, **lim),
                _p("B.L1.roughness", 3.0), _p("B.L2.sld", 2.07e-6), _p("B.L2.roughness", 3.0),
                _p("mix.fraction", f, vary=vary, min=0.0, max=1.0)]

    q = np.linspace(0.01, 0.2, 50)
    ch = [{"q": q.tolist(), "r": [1.0] * 50, "dr": [1.0] * 50}]
    m = np.array(evaluate_reflectivity(model(3.5e-6, 4.5e-6, 0.3, False), ch)["curves"][0]["model"])
    sig = 0.03 * m + 1e-7
    ch[0]["r"] = (m + np.random.default_rng(1).normal(0, sig)).tolist()
    ch[0]["dr"] = sig.tolist()
    fit = fit_reflectivity(model(3.6e-6, 4.4e-6, 0.35), ch)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    start = [{**p, "value": got[p["name"]]} for p in model(3.6e-6, 4.4e-6, 0.35)]
    out = sample_reflectivity_nuts(start, ch, chains=4, warmup=150, draws=150, seed=2,
                                   band_draws=10, starts=6)
    assert out["method"] == "nuts" and out["convergence"]["converged"] is False
    assert out["convergence"]["solutions_at_start"] >= 2
    text = " ".join(out["warnings"])
    assert "separate solutions" in text and "use DREAM" in text
    assert out["convergence"]["rhat_max"] > 1.1
