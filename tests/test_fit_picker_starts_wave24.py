"""Wave 24: the picker's start for InvsPoly and ExpAssoc2 (the two strict xfails removed).

Each case is the shape of an Origin planted fixture (parameters read off the fixture, data
drawn here so CI needs no corpus). The corpus-backed assertion is
``test_fit_lib_gaps.test_picker_reaches_origins_residual_on_its_own_fixture``.

* InvsPoly: the start prefers a denominator that keeps one sign over the data, and takes one
  with a pole inside the data only when that fits much better (data that run through a pole).
  The centre and width are scanned over the data, not tied to the largest |y|, which a pole
  spike misleads.
* ExpAssoc2: the time constants are scanned with either sign. Origin's optimum on its fixture
  is a growth (Tau2 < 0) and a near-linear term (Tau1 of order -1e3).
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_guess_origin_generic import build_generic_guesses
from quantized.calc.fit_models import FIT_MODELS, evaluate
from quantized.calc.fit_models_origin_peak2 import _invspoly_den_ok

client = TestClient(app)

POLE_CASE = [-0.7359, 1.242, 2.481, 0.3751, 2.535, -0.4576, -0.3085]  # planted pole at 3.18
SMOOTH_CASE = [0.2, 2.5, 2.0, 3.0, 0.4, 0.05, 0.01]  # denominator > 0 everywhere
GROWTH_CASE = [0.6234, 1.061, -0.1176, 0.2914, 1.171, 0.6452, -0.8103]  # Tau2 < 0


def _data(
    name: str, params: list[float], x: np.ndarray, seed: int, sigma: float | None = None
) -> tuple[np.ndarray, float]:
    """Truth plus noise: ``sigma`` absolute, else 0.3% of the curve's range."""
    truth = np.asarray(evaluate(name, x, np.asarray(params, float)), float)
    rng = np.random.default_rng(seed)
    y = truth + rng.normal(0, sigma if sigma else 0.003 * float(np.ptp(truth)), x.shape)
    return y, float(np.sum((y - truth) ** 2))


def _fit(name: str, x: np.ndarray, y: np.ndarray) -> dict[str, Any]:
    body: dict[str, Any] = {"model": name, "x": x.tolist(), "y": y.tolist()}
    resp = client.post("/api/fitting/fit", json=body)  # no p0: the picker's start
    assert resp.status_code == 200, resp.text
    out: dict[str, Any] = resp.json()
    return out


def _den(x: np.ndarray, p: list[float]) -> np.ndarray:
    u = 2 * (x - p[1]) / p[2]
    return np.asarray(1 + p[4] * u**2 + p[5] * u**4 + p[6] * u**6, float)


@pytest.mark.parametrize(
    ("name", "params", "x", "sigma", "seed"),
    [
        # sigma 0.01 is the corpus fixture's own noise (its residual sum is 0.0069 over 60).
        ("InvsPoly", POLE_CASE, np.linspace(0, 5, 60), 0.01, s)
        for s in range(6)
    ] + [
        ("InvsPoly", SMOOTH_CASE, np.linspace(0, 5, 60), 0.003, 0),
        ("ExpAssoc2", GROWTH_CASE, np.linspace(0.5, 10, 60), None, 1),
    ],
)
def test_picker_reaches_the_noise_floor_through_the_route(
    name: str, params: list[float], x: np.ndarray, sigma: float | None, seed: int
) -> None:
    y, floor = _data(name, params, x, seed=seed, sigma=sigma)
    r = _fit(name, x, y)
    fitted = np.asarray(r["yFit"], float)
    assert float(np.sum((y - fitted) ** 2)) <= 1.05 * floor
    again = np.asarray(evaluate(name, x, np.asarray(r["params"], float)), float)
    np.testing.assert_allclose(again, fitted, rtol=1e-9, atol=1e-9 * float(np.ptp(y)))


def test_invspoly_smooth_data_start_has_no_pole_inside_the_data() -> None:
    x = np.linspace(0, 5, 60)
    y, _ = _data("InvsPoly", SMOOTH_CASE, x, seed=0, sigma=0.003)
    g = build_generic_guesses()["InvsPoly"](x, y)
    assert g is not None
    d = _den(np.linspace(0, 5, 20001), g)
    assert bool(np.all(d > 0) or np.all(d < 0)), "the picker started at a pole inside the data"


def test_invspoly_pole_data_start_is_allowed_to_cross() -> None:
    x = np.linspace(0, 5, 60)
    y, _ = _data("InvsPoly", POLE_CASE, x, seed=0, sigma=0.01)
    g = build_generic_guesses()["InvsPoly"](x, y)
    assert g is not None
    d = _den(np.linspace(0, 5, 20001), g)
    assert d.min() < 0 < d.max()  # the data demand it; a pole-free start fits ~100x worse


def test_invspoly_denominator_check_equals_a_dense_numpy_scan() -> None:
    rng = np.random.default_rng(5)
    x = np.linspace(0, 5, 60)
    dense = np.linspace(0, 5, 100001)
    for _ in range(300):
        p = [0.0, float(rng.uniform(0, 5)), float(rng.uniform(0.3, 6)),
             1.0, float(rng.uniform(-3, 8)), float(rng.uniform(-3, 3)), float(rng.uniform(-3, 3))]
        d = _den(dense, p)
        # The check also guards between samples, so it equals the dense scan (not the samples).
        expected = bool(np.all(d > 0) or np.all(d < 0))
        assert _invspoly_den_ok(x, np.asarray(p, float)) == expected or _grazing(d)


def _grazing(d: np.ndarray) -> bool:
    """A denominator that touches zero within the dense scan's resolution (either answer)."""
    return bool(np.min(np.abs(d)) < 1e-3)


def test_expassoc2_time_constants_are_scanned_with_either_sign() -> None:
    from quantized.calc.fit_guess_origin_generic import _candidates

    x = np.linspace(0.5, 10, 60)
    c = _candidates("ws", x, x)
    assert min(c) < 0 < max(c)
    assert sorted(c) == sorted(-v for v in c)  # symmetric
    assert FIT_MODELS["ExpAssoc2"]["paramNames"][5:] == ["Tau1", "Tau2"]


def test_alt_kinds_must_name_the_same_parameters_as_kinds() -> None:
    from quantized.calc.fit_models_origin_dsl import define

    with pytest.raises(ValueError, match="alt_kinds"):
        define("NoSuchAltKinds", "Peak", "a,b", lambda x, a, b: a * x + b,
               lin="a", kinds="b=w", alt_kinds="a=w")
