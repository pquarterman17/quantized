"""The evidence estimators: against a linear model whose evidence is known in closed form, and
against one another on reflectivity fits."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest

from quantized.calc.refl_evidence import (
    EvidenceModel,
    build,
    importance,
    laplace,
    likelihood_form,
    nested,
    widening_shift,
)
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity


class LinearModel(EvidenceModel):
    """chi2 = (x - mu)^T P (x - mu) + c0 on the unit cube; ln Z = -c0/2 + ln det(2 pi P^-1)/2."""

    def __init__(self, mu: np.ndarray[Any, Any], prec: np.ndarray[Any, Any],
                 c0: float = 3.0) -> None:
        self.mu, self.prec, self.c0 = mu, prec, c0
        self.dim, self.n_points, self.form, self.n_evaluations = mu.size, 50, "given", 0
        self.names = [f"p{i}" for i in range(mu.size)]

    def chi2(self, x: Any) -> float:
        self.n_evaluations += 1
        d = np.asarray(x) - self.mu
        return float(d @ self.prec @ d + self.c0)

    def hessian(self, x: Any) -> tuple[Any, float]:
        return self.prec.copy(), self.chi2(x)


def _truth(mu: np.ndarray[Any, Any], prec: np.ndarray[Any, Any], c0: float) -> float:
    return -0.5 * c0 + 0.5 * float(np.linalg.slogdet(2 * math.pi * np.linalg.inv(prec))[1])


@pytest.mark.parametrize("d", [1, 3])
def test_the_three_estimators_know_a_linear_model(d: int) -> None:
    rng = np.random.default_rng(d)
    a = rng.normal(size=(d, d))
    prec = (a @ a.T + d * np.eye(d)) * 4.0e3  # sigma ~ 0.01 to 0.02: well inside the box
    mu = np.full(d, 0.5)
    m = LinearModel(mu, prec)
    want = _truth(mu, prec, 3.0)
    lap = laplace(m, mu)
    assert lap.log_z == pytest.approx(want, abs=1e-9)
    imp = importance(m, mu, n=4000, seed=1)
    assert abs(imp.log_z - want) < 4 * imp.log_z_err + 0.02
    assert imp.ess is not None and imp.ess > 0.3
    nst = nested(m, n_live=120, seed=2)
    assert abs(nst.log_z - want) < 4 * nst.log_z_err + 0.2


def test_a_wall_of_the_box_is_corrected_and_a_flat_direction_is_no_wider_than_the_box() -> None:
    m = LinearModel(np.array([0.0]), np.array([[1.0e4]]), c0=1.0)
    want = -0.5 + math.log(0.5) + 0.5 * math.log(2 * math.pi / 1.0e4)  # half the Gaussian is inside
    assert laplace(m, np.array([0.0])).log_z == pytest.approx(want, abs=1e-6)
    flat = LinearModel(np.array([0.5]), np.array([[1e-3]]), c0=1.0)
    assert laplace(flat, np.array([0.5])).log_z < 0.0  # a prior-wide posterior: ln Z <= 0


def test_widening_the_limits_costs_ln_two_per_value() -> None:
    assert widening_shift(3) == pytest.approx(-3 * math.log(2))
    prec = np.array([[4.0e4]])
    narrow = laplace(LinearModel(np.array([0.5]), prec), np.array([0.5])).log_z
    # the same posterior in a box twice as wide has x twice as small: prec x 4, ln Z - ln 2
    wide = laplace(LinearModel(np.array([0.5]), prec * 4.0), np.array([0.5])).log_z
    assert wide - narrow == pytest.approx(-math.log(2), abs=1e-9)
    assert likelihood_form(1.0, 80, "dr") == "given"
    assert likelihood_form(1.5, 80, "dr") == "marginal"
    assert likelihood_form(1.0, 80, "log") == "marginal"


def _film(with_layer: bool) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    def p(name: str, v: float, **kw: Any) -> dict[str, Any]:
        return {"name": name, "value": v, **kw}

    ps = [p("L0.sld", 0.0), p("L1.thickness", 200.0, vary=True, min=150.0, max=250.0),
          p("L1.sld", 4e-6, vary=True, min=3e-6, max=5e-6),
          p("L1.roughness", 5.0, vary=True, min=1.0, max=10.0), p("L2.sld", 2.07e-6),
          p("L2.roughness", 3.0, vary=True, min=1.0, max=8.0)]
    q = np.linspace(0.01, 0.25, 80)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02}]
    ev = evaluate_reflectivity([{**x, "vary": False} for x in ps], ch)
    m = np.array(ev["curves"][0]["model"])
    rng = np.random.default_rng(5)
    ch[0]["dr"] = (0.05 * m).tolist()
    ch[0]["r"] = (m + rng.normal(0, 0.05 * m)).tolist()
    return ps, ch


def test_laplace_importance_and_nested_agree_on_a_reflectivity_fit() -> None:
    ps, ch = _film(True)
    fit = fit_reflectivity(ps, ch)
    start = [{**x, "value": next(f["value"] for f in fit["parameters"] if f["name"] == x["name"])}
             for x in ps]
    m = build(start, ch, weighting="dr", graded=None, repeats=None, form="given")
    xhat = m.x0
    lap, imp = laplace(m, xhat), importance(m, xhat, n=2500, seed=3)
    nst = nested(m, n_live=80, seed=4, repeats=1, max_evaluations=40_000)
    assert imp.ess is not None and imp.ess > 0.2
    assert abs(imp.log_z - nst.log_z) < 4 * math.hypot(imp.log_z_err, nst.log_z_err) + 0.3
    assert abs(lap.log_z - imp.log_z) < 1.5  # the Gaussian approximation of a mild posterior
