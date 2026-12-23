"""Which parameters each channel depends on, and that nothing is lost by computing only those.

A joint fit of several data sets builds, contracts and averages only the columns a channel group
can depend on (``calc.refl_grad_deps``). The map is probed from the model's own builders, so it
is only as good as the probing: every feature below is computed in full (every column for every
channel) and sparsely, and (1) the columns the map leaves out must be exactly 0 in the full
Jacobian, at two different points, and (2) the sparse Jacobian must be the full one. The same
map drives the finite differences (``calc.refl_grad_diff``), compared with the solver's own.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from scipy.optimize._numdiff import approx_derivative

from _refl_moment_build import SPINS
from _refl_recovery import LAM, _p, _q, domains, fields
from _refl_repeat_synth import block_model
from quantized.calc import refl_grad_model
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity, residual_function
from quantized.calc.refl_grad_diff import SparseDifference
from quantized.calc.refl_grad_inputs import group_key
from quantized.calc.refl_grad_request import gradient_objective

Case = tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any]]


def _data(params: list[dict[str, Any]], chans: list[dict[str, Any]], **kw: Any
          ) -> list[dict[str, Any]]:
    flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in chans]
    ev = evaluate_reflectivity([{**p, "vary": False} for p in params], flat, **kw)
    out = []
    for c, cur in zip(chans, ev["curves"], strict=True):
        m = np.array(cur["model"])
        out.append({**c, "r": (m * 1.02).tolist(), "dr": np.maximum(0.05 * m, 1e-12).tolist()})
    return out


def _fields(k: int) -> Case:
    p, ch = fields(k)
    return p, ch, {}


def _expressions_across_fields() -> Case:
    p, ch = fields(3)
    for x in p:
        if x["name"] == "S2.L1.msld":
            x.update(vary=False, expr="0.5 * L1.msld")
        if x["name"] == "S3.L1.msld":
            x.update(vary=False, expr="S2.L1.msld + 2e-7")
    return p, ch, {}


def _ties_between_fields() -> Case:
    p, ch = fields(3)
    for x in p:
        if x["name"] == "S3.L1.msld":
            x.update(vary=False, tie="S2.L1.msld")
    return p, ch, {}


def _domains() -> Case:
    p, ch = domains(3)
    return p, ch, {}


def _own_thickness_and_instrument_values() -> Case:
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 200.0, vary=True, min=120.0, max=280.0),
         _p("L1.sld", 4e-6), _p("L1.roughness", 5.0, vary=True, min=0.5, max=12.0),
         _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
         _p("scale", 1.0, vary=True, min=0.7, max=1.3),
         _p("S2.scale", 1.0, vary=True, min=0.7, max=1.3),
         _p("S2.L1.thickness", 210.0, vary=True, min=120.0, max=280.0),
         _p("theta_offset", 0.01, vary=True, min=-0.1, max=0.1),
         _p("S2.theta_offset", 0.02, vary=True, min=-0.1, max=0.1)]
    q = _q(3.0, 70)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "wavelength": LAM,
           "dq": (0.02 * q + 3e-4).tolist()},
          {"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "wavelength": LAM,
           "dq": (0.02 * q + 3e-4).tolist(), "stack": "S2", "scale": "S2.scale",
           "theta_offset": "S2.theta_offset"}]
    return p, ch, {}


def _graded_and_two_samples() -> Case:
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 140.0, vary=True, min=90.0, max=200.0),
         _p("L1.roughness", 3.0)]
    p += [_p(f"L1.knot{j}.sld", 2e-6 + 1.1e-6 * j, vary=True, min=0.5e-6, max=9e-6)
          for j in range(3)]
    p += [_p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
          _p("S2.scale", 1.0, vary=True, min=0.7, max=1.3),
          _p("scale", 1.0, vary=True, min=0.7, max=1.3)]
    q = np.linspace(0.01, 0.2, 50)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02},
          {"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02,
           "stack": "S2", "scale": "S2.scale"}]
    return p, ch, {"graded": [{"layer": 1, "method": "pchip", "slices": 16}]}


def _repeats_with_drift_in_a_sample() -> Case:
    p, rep = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)], 12, free=True)
    p += [_p("repeat1.thickness_drift", 0.03, vary=True, min=-0.1, max=0.1),
          _p("S2.scale", 1.0, vary=True, min=0.7, max=1.3),
          _p("S2.L1.thickness", 31.0, vary=True, min=10.0, max=60.0)]
    q = np.linspace(0.01, 0.4, 60)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02},
          {"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02,
           "stack": "S2", "scale": "S2.scale"}]
    return p, ch, {"repeats": rep}


def _spin_flip_fields() -> Case:
    p = [_p("L0.sld", 0.0), _p("L1.thickness", 200.0, vary=True, min=140.0, max=260.0),
         _p("L1.sld", 4e-6), _p("L1.roughness", 4.0, vary=True, min=0.5, max=10.0),
         _p("L1.msld", 1.4e-6, vary=True, min=0.0, max=3e-6),
         _p("L1.mangle", 35.0, vary=True, min=0.0, max=80.0),
         _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0),
         _p("S2.L1.msld", 1.0e-6, vary=True, min=0.0, max=3e-6),
         _p("S2.L1.mangle", 50.0, vary=True, min=0.0, max=80.0)]
    q = np.linspace(0.01, 0.1, 30)
    ch = []
    for sid in (None, "S2"):
        for s in SPINS:
            ch.append({"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "spin": s,
                       "resolution": 0.02, **({} if sid is None else {"stack": sid})})
    return p, ch, {}


CASES: dict[str, Callable[[], Case]] = {
    "fields": lambda: _fields(3),
    "expressions across fields": _expressions_across_fields,
    "ties between fields": _ties_between_fields,
    "second domain": _domains,
    "own thickness and instrument values": _own_thickness_and_instrument_values,
    "graded layer": _graded_and_two_samples,
    "repeats with drift": _repeats_with_drift_in_a_sample,
    "spin flip fields": _spin_flip_fields,
}


def _jac(go: Any, x: np.ndarray[Any, Any]) -> np.ndarray[Any, Any]:
    return np.asarray(go.residuals_and_jacobian(x)[1])


@pytest.mark.parametrize("name", sorted(CASES))
def test_the_sparse_jacobian_is_the_full_one_and_the_map_leaves_out_only_zeros(name: str) -> None:
    p, ch, kw = CASES[name]()
    data = _data(p, ch, **kw)
    full = gradient_objective(p, data, sparse=False, **kw)
    sparse = gradient_objective(p, data, sparse=True, **kw)
    deps = sparse.model.deps(np.clip(sparse.x0, 0.1, 0.9))
    rng = np.random.default_rng(5)
    saved = sparse.model.stack
    keys = [group_key(c, saved.for_channel(c)) for c in sparse.chans]
    sizes = np.cumsum([0] + [int(m.sum()) for m in sparse.masks])
    for x in (np.clip(sparse.x0, 0.1, 0.9), rng.uniform(0.15, 0.85, sparse.x0.size)):
        jf, js = _jac(full, x), _jac(sparse, x)
        np.testing.assert_allclose(js, jf, rtol=1e-9, atol=1e-9 * np.abs(jf).max())
        for i, key in enumerate(keys):  # outside the map the FULL Jacobian is exactly 0
            out = np.setdiff1d(np.arange(x.size), deps[key])
            assert np.all(jf[sizes[i]:sizes[i + 1]][:, out] == 0.0), (name, i)


def test_several_fields_really_are_sparse() -> None:
    p, ch, kw = _fields(3)
    go = gradient_objective(p, _data(p, ch, **kw), **kw)
    deps = go.model.deps(np.clip(go.x0, 0.1, 0.9))
    sizes = sorted({d.size for d in deps.values()})
    assert len(deps) >= 3 and sizes[0] < go.x0.size  # a field does not depend on the others'


def test_the_two_ways_of_building_the_columns_agree(monkeypatch: pytest.MonkeyPatch) -> None:
    """Averaging the columns after contracting (the default for a few columns) and averaging
    the row derivatives and contracting after (for many) are the same number."""
    p, ch, kw = _fields(2)
    data = _data(p, ch, **kw)
    go = gradient_objective(p, data, **kw)
    x = np.clip(go.x0, 0.1, 0.9)
    base = _jac(go, x)
    for mode in ("late", "early"):
        monkeypatch.setattr(refl_grad_model, "CONTRACT", mode)
        again = gradient_objective(p, data, **kw)
        np.testing.assert_allclose(_jac(again, x), base, rtol=1e-9,
                                   atol=1e-9 * np.abs(base).max())


@pytest.mark.parametrize("name", ["fields", "second domain", "spin flip fields",
                                  "expressions across fields"])
def test_sparse_differences_are_the_solvers_and_cost_less(name: str) -> None:
    p, ch, kw = CASES[name]()
    data = _data(p, ch, **kw)
    go = gradient_objective(p, data, **kw)
    _a, _b, _c, _d, res, _e = residual_function(p, data, "dr", kw.get("graded"),
                                                kw.get("repeats"))
    x = np.clip(go.x0, 0.1, 0.9)
    sd = SparseDifference(go.model, "dr")
    got = sd.jacobian(x)
    want = approx_derivative(res, x, method="2-point", bounds=(0.0, 1.0))
    np.testing.assert_allclose(got, want, rtol=1e-6, atol=1e-6 * np.abs(want).max())
    assert sd.equivalents <= x.size + 1  # never more whole-model evaluations than the solver


def test_a_fit_with_sparse_differences_equals_the_old_fit() -> None:
    p, ch, kw = _spin_flip_fields()
    data = _data(p, ch, **kw)
    new = fit_reflectivity(p, data, max_nfev=25)
    old = fit_reflectivity(p, data, max_nfev=25, gradient=False)
    assert new["gradient"]["method"] == "finite_difference"
    assert new["chi2"] == pytest.approx(old["chi2"], rel=1e-6, abs=1e-9)
    assert new["n_evaluations"] <= old["n_evaluations"]


def test_a_dependence_that_only_starts_to_matter_during_the_fit_is_kept() -> None:
    """``max`` hides one of its arguments: where L1.msld is the smaller one at every probing
    point, the map would call field 2 independent of it, and its slope would be a silent 0."""
    p, ch = fields(3)
    for x in p:
        if x["name"] == "S2.L1.msld":
            x.update(vary=False, expr="max(L1.msld, 1e-3 * L1.sld + 9e-7)")
    obj = gradient_objective(p, _data(p, ch))
    deps = obj.model.deps(obj.params.x0())
    free = [obj.params.names[i] for i in obj.params.free]
    assert "L1.msld" in free
    assert all(free.index("L1.msld") in d for d in deps.values())
