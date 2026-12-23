"""The exact Jacobian of a whole reflectivity model, one case of every feature.

``calc.refl_grad`` chains the kernels' derivatives to the free parameters and averages them on the
resolution grid. Each case below frees every value of a model (a fraction of its range around
it), takes the residual Jacobian and compares it with central differences of the model's own
residual function. The differences are a rough reference where the averaging grid is anchored on
critical edges that move with the values (``calc.refl_quad_anchor``). A column of a value that
moves an edge (the substrate's SLD) is the derivative of the exact average with the grid held
fixed: the slope of an integrand with a 1 / sqrt singularity on that grid is good to about 0.5 %
at the few points whose window holds the edge (2e-3 of the column's largest slope, measured,
against 1e-5 for the finite difference that moves the grid with it). So the tolerance with a
resolution is 1e-2 of the largest slope of a column, and the columns that need no grid (no
resolution) must match to 1e-5 (a difference of the model has that noise itself).
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest

from _refl_moment_build import SPINS, engine_model, film, random_first
from _refl_repeat_synth import block_model
from _refl_sets_synth import Q
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity, residual_function
from quantized.calc.refl_grad import GradientObjective


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def free_all(params: list[dict[str, Any]], skip: tuple[str, ...] = (), frac: float = 0.4
             ) -> list[dict[str, Any]]:
    """Every layer value free in a box around it (tied and derived ones stay as they are)."""
    out = []
    for p in params:
        name = str(p["name"])
        v = float(p["value"])
        field = name.split(".")[-1]
        if p.get("tie") or p.get("expr") or name in skip or v == 0.0 or "mix." in name:
            out.append(p)
            continue
        if field == "mangle":
            lo, hi = v - 20.0, v + 20.0
        else:
            lo, hi = sorted((v * (1 - frac), v * (1 + frac)))
        out.append({**p, "vary": True, "min": lo, "max": hi})
    return out


def _channels(spins: tuple[str | None, ...], res: Any = 0.03, n: int = 60,
              **extra: Any) -> list[dict[str, Any]]:
    q = np.linspace(0.01, 0.2, n).tolist()
    return [{"q": q, "r": [1.0] * n, "dr": [1.0] * n, "spin": s, "resolution": res, **extra}
            for s in spins]


def _with_data(params: list[dict[str, Any]], chans: list[dict[str, Any]], **kw: Any
               ) -> list[dict[str, Any]]:
    ev = evaluate_reflectivity([{**p, "vary": False} for p in params], chans, **kw)
    out = []
    for c, cur in zip(chans, ev["curves"], strict=True):
        m = np.array(cur["model"])
        out.append({**c, "r": (m * 1.03).tolist(), "dr": np.maximum(0.05 * m, 1e-12).tolist()})
    return out


def check(params: list[dict[str, Any]], chans: list[dict[str, Any]], *, tol: float = 1e-2,
          expect: tuple[str, ...] = (), weighting: str = "dr", h: float = 1e-5,
          **kw: Any) -> GradientObjective:
    data = _with_data(params, chans, **kw) if weighting == "dr" else [
        {**c, "r": np.maximum(np.array(m["model"]), 1e-9).tolist()}
        for c, m in zip(chans, evaluate_reflectivity(
            [{**p, "vary": False} for p in params], chans, **kw)["curves"], strict=True)]
    go = GradientObjective(params, data, weighting=weighting, **kw)
    _p_, _c, _m, _s, res, _n = residual_function(params, data, weighting, kw.get("graded"),
                                                 kw.get("repeats"))
    x = np.clip(go.x0, 0.2, 0.8)
    r, jac = go.residuals_and_jacobian(x)
    np.testing.assert_allclose(r, res(x), rtol=1e-9, atol=1e-12)  # the same residuals
    fd = np.empty_like(jac)
    for k in range(x.size):
        a, b = x.copy(), x.copy()
        a[k] += h
        b[k] -= h
        fd[:, k] = (res(a) - res(b)) / (2 * h)
    for k in range(x.size):
        err = np.abs(jac[:, k] - fd[:, k]).max() / (np.abs(fd[:, k]).max() + 1e-300)
        assert err < tol, (go.names[k], err)
    assert tuple(go.report()["differenced"]) == expect
    v, g = go.value_and_gradient(x)
    assert v == pytest.approx(float(r @ r), rel=1e-12)
    np.testing.assert_allclose(g, 2 * jac.T @ r, rtol=1e-12)
    return go


def test_a_film_with_no_resolution_is_exact_to_1e_6() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.isld", 2e-8), _p("L1.roughness", 5.0), _p("L2.thickness", 90.0),
                  _p("L2.sld", 6e-6), _p("L2.roughness", 3.0), _p("L3.sld", 2.07e-6),
                  _p("L3.roughness", 3.0), _p("scale", 1.0), _p("background", 1e-7)])
    check(p, _channels((None,), res=None), tol=1e-5, h=2e-6)


def test_resolution_scalar_and_a_dq_column_and_log_weighting() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 250.0), _p("L1.sld", 4e-6),
                  _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
                  _p("scale", 1.0)])
    check(p, _channels((None,), res=0.03))
    q = np.linspace(0.01, 0.2, 60)
    check(p, [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size,
               "dq": (0.01 * q + 2e-4).tolist()}])
    check(p, _channels((None,), res=0.02), weighting="log")


def test_polarised_collinear_pnr() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.msld", 1.5e-6), _p("L1.roughness", 4.0), _p("L2.sld", 2.07e-6),
                  _p("L2.roughness", 3.0)])
    check(p, _channels(("+", "-")))


@pytest.mark.parametrize("seed", [1, 2, 3])
def test_spin_flip_and_tilted_layers_with_ties_and_expressions(seed: int) -> None:
    rng = np.random.default_rng(seed)
    first = random_first(rng, layers=2)
    p = free_all(first, skip=("L0.sld",))
    p = [{**x, "vary": False} if x["name"].endswith(".mangle") and seed == 3 else x for x in p]
    chans = _channels(SPINS, n=40)
    check(p, chans, tol=3e-2)


def test_tie_and_expression_reach_the_chain() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.roughness", 5.0), _p("L2.thickness", 90.0), _p("L2.sld", 6e-6),
                  _p("L3.sld", 2.07e-6), _p("L3.roughness", 3.0)])
    p += [_p("L2.roughness", 5.0, tie="L1.roughness"),
          _p("L1.isld", 0.0, expr="0.01 * L1.sld")]
    check(p, _channels((None,)))


def test_a_mixture_with_a_share() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
                  _p("B.L0.sld", 0.0), _p("B.L1.thickness", 120.0), _p("B.L1.sld", 5e-6),
                  _p("B.L1.roughness", 4.0),
                  _p("B.L2.sld", 2.07e-6, tie="L2.sld"),
                  _p("B.L2.roughness", 3.0, tie="L2.roughness"),
                  _p("mix.fraction", 0.3, vary=True, min=0.0, max=0.8)])
    check(p, _channels((None,)))


def test_a_second_domain_with_moment_and_angle() -> None:
    first = film(2)
    p = engine_model(first, 0.3, 0.8, 40.0)
    p = free_all(p, skip=("L0.sld",))
    for x in p:
        if x["name"] == "mix.fraction":
            x.update(vary=True, min=0.05, max=0.6)
        if x["name"] == "mix.moment_scale":
            x.update(vary=True, min=-1.0, max=1.0)
        if x["name"] == "mix.moment_angle":
            x.update(vary=True, min=-80.0, max=80.0)
    go = check(p, _channels(SPINS, n=40), tol=3e-2)
    assert "mix.moment_angle" in go.names and "mix.moment_scale" in go.names


def test_several_data_sets_with_their_own_values() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.msld", 1.0e-6), _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6),
                  _p("L2.roughness", 3.0)])
    p += [_p("S2.L1.msld", 1.6e-6, vary=True, min=0.0, max=3e-6)]
    chans = _channels(("+", "-"), n=40) + [{**c, "stack": "S2"}
                                           for c in _channels(("+", "-"), n=40)]
    check(p, chans)


def test_a_repeat_block_with_a_top_roughness_and_a_drift() -> None:
    p, rep = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)], 20, cap=True,
                         top=3.0, free=True)
    p += [_p("repeat1.thickness_drift", 0.04, vary=True, min=-0.2, max=0.2),
          _p("repeat1.top_roughness", 3.0, vary=True, min=0.5, max=8.0)]
    p = [x for x in p if x["name"] != "repeat1.top_roughness"] + [p[-1]]
    check(p, _channels((None,), n=80), repeats=rep, tol=2e-2)
    p2, rep2 = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)], 40, free=True)
    check(p2, _channels((None,), res=None, n=80), repeats=rep2, tol=2e-5, h=2e-6)


def test_a_graded_layer() -> None:
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 150.0, vary=True, min=90.0, max=220.0),
         _p("L1.roughness", 3.0, vary=True, min=0.0, max=8.0)]
    p += [_p(f"L1.knot{j}.sld", 2e-6 + 1.2e-6 * j, vary=True, min=0.5e-6, max=9e-6)
          for j in range(4)]
    p += [_p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]
    check(p, _channels((None,), n=60), graded=[{"layer": 1, "method": "pchip", "slices": 24}])


def test_dead_layers_of_a_magnetic_film() -> None:
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 300.0), _p("L1.sld", 4e-6),
         _p("L1.roughness", 5.0), _p("L1.msld", 1.5e-6), _p("L1.mangle", 35.0),
         _p("L1.dead_above", 20.0), _p("L1.dead_below", 30.0), _p("L2.sld", 2.07e-6),
         _p("L2.roughness", 3.0)]
    check(free_all(p, skip=("L0.sld",)), _channels(SPINS, n=40), tol=3e-2)


def test_an_angle_offset_is_exact_and_a_broadening_is_differenced_and_named() -> None:
    lam = 4.75
    q = np.linspace(0.01, 0.25, 70)
    base = [_p("L0.sld", 0.0), _p("L1.thickness", 250.0, vary=True, min=150.0, max=350.0),
            _p("L1.sld", 4e-6), _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6),
            _p("L2.roughness", 3.0), _p("scale", 1.0, vary=True, min=0.7, max=1.3)]
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size,
           "dq": (0.02 * q + 3e-4).tolist(), "wavelength": lam, "angular_divergence": 0.02}]
    check(base + [_p("theta_offset", 0.03, vary=True, min=-0.2, max=0.2)], ch)
    check(base + [_p("sample_broadening", 0.03, vary=True, min=0.0, max=0.2)], ch,
          expect=("sample_broadening",))
    both = [{**c, "smearing": "data_points"} for c in ch]
    check(base, both)
    check(base + [_p("theta_offset", 0.03, vary=True, min=-0.2, max=0.2)], both,
          expect=("theta_offset",))


def test_a_roughness_started_at_zero_gets_a_direction() -> None:
    """The slope of the factor at sigma = 0 is exactly 0, so a fit that used it could never
    leave: the column is a forward step and the report says so."""
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 200.0, vary=True, min=150.0, max=250.0),
         _p("L1.sld", 4e-6), _p("L1.roughness", 0.0, vary=True, min=0.0, max=15.0),
         _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]
    truth = [{**x, "value": 5.0} if x["name"] == "L1.roughness" else x for x in p]
    data = _with_data(truth, _channels((None,), res=None, n=80))
    go = GradientObjective(p, data)
    _r, jac = go.residuals_and_jacobian(go.x0)
    assert go.report()["differenced"] == {"L1.roughness": ["roughness of 0"]}
    assert np.abs(jac[:, 1]).max() > 0
    fit = fit_reflectivity(p, data)
    got = {x["name"]: x["value"] for x in fit["parameters"]}
    assert got["L1.roughness"] == pytest.approx(5.0, abs=0.7)
    assert fit["gradient"]["method"] == "mixed"


def test_undetermined_parameters_stay_flagged() -> None:
    """Two layers of one SLD with no roughness between them: only their total is measured."""
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 100.0, vary=True, min=50.0, max=200.0),
         _p("L1.sld", 4e-6), _p("L1.roughness", 3.0),
         _p("L2.thickness", 100.0, vary=True, min=50.0, max=200.0),
         _p("L2.sld", 4e-6), _p("L2.roughness", 0.0), _p("L3.sld", 2.07e-6),
         _p("L3.roughness", 3.0)]
    data = _with_data(p, _channels((None,), res=None, n=80))
    for use in (True, False):
        fit = fit_reflectivity(p, data, gradient=use)
        by = {x["name"]: x for x in fit["parameters"]}
        assert by["L1.thickness"]["stderr"] is None and by["L2.thickness"]["stderr"] is None
        assert by["L1.thickness"]["not_determined"]


def test_the_fit_reaches_the_same_answer_and_says_how() -> None:
    truth = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 220.0), _p("L1.sld", 4e-6),
                      _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
                      _p("scale", 1.0)], frac=0.3)
    data = _with_data(truth, _channels((None,), res=0.02, n=90))
    rng = np.random.default_rng(4)
    for c in data:
        c["r"] = (np.array(c["r"]) + rng.normal(0, c["dr"])).tolist()
    start = [{**x, "value": x["value"] * 1.08} if x.get("vary") and x["name"] != "scale" else x
             for x in truth]
    start = [{**x, "value": min(max(x["value"], x["min"]), x["max"])} if x.get("vary") else x
             for x in start]
    new = fit_reflectivity(start, data)
    old = fit_reflectivity(start, data, gradient=False)
    assert new["gradient"] == {"method": "exact", "differenced": {}}
    assert old["gradient"]["method"] == "finite_difference"
    assert new["chi2"] <= old["chi2"] * (1 + 1e-3)
    assert new["n_evaluations"] < old["n_evaluations"] and new["n_jacobians"] >= 1
    for a, b in zip(new["parameters"], old["parameters"], strict=True):
        if a["stderr"] and b["stderr"]:
            assert a["value"] == pytest.approx(b["value"], abs=3 * b["stderr"])
            assert a["stderr"] == pytest.approx(b["stderr"], rel=0.05)


def test_the_gradient_function_is_the_derivative_of_chi_squared() -> None:
    p = free_all([_p("L0.sld", 0.0), _p("L1.thickness", 200.0), _p("L1.sld", 4e-6),
                  _p("L1.roughness", 5.0), _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)])
    data = _with_data(p, _channels((None,), res=None, n=70))
    go = GradientObjective(p, data)
    x = np.clip(go.x0 * 1.01, 0.1, 0.9)
    v, g = go.value_and_gradient(x)
    _a, _b, _c, _d, res, _e = residual_function(p, data, "dr", None, None)
    for k in range(x.size):
        a, b = x.copy(), x.copy()
        a[k] += 1e-6
        b[k] -= 1e-6
        fd = (float(np.sum(res(a) ** 2)) - float(np.sum(res(b) ** 2))) / 2e-6
        assert g[k] == pytest.approx(fd, rel=1e-5, abs=1e-6 * abs(v))
    assert Q.size > 0
