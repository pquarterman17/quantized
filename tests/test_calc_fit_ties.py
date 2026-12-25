"""Ties in a fit: by-identity expression resolution and error propagation."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient
from numpy.testing import assert_allclose

import quantized.api as qz
from quantized.app import create_app
from quantized.calc.fit_constraints import compile_ties, tied_curve_fit
from quantized.calc.fit_models import FIT_MODELS, default_fixed, evaluate
from quantized.calc.fitting import curve_fit

client = TestClient(create_app())


def _line(x: np.ndarray, p: np.ndarray) -> np.ndarray:
    return p[0] * x + p[1]


def test_references_resolve_by_identity_not_order_of_appearance() -> None:
    expand, free = compile_ties(["", "c*2", ""], ["a", "b", "c"])
    assert free == [0, 2]
    assert expand(np.array([1.0, 5.0])).tolist() == [1.0, 10.0, 5.0]
    expand, _ = compile_ties(["", "", "p2-amp1"], ["amp1", "amp2", "sum"])
    assert expand(np.array([1.0, 5.0]))[2] == 4.0


@pytest.mark.parametrize(
    ("ties", "why"),
    [(["b", "c", ""], "itself tied"), (["q*2", "", ""], "unknown"),
     (["2*", "", ""], "constraint for"), (["x", "", ""], "depend on x"),
     (["1", "2", "3"], "at least one")],
)
def test_bad_ties_are_refused(ties: list[str], why: str) -> None:
    with pytest.raises(ValueError, match=why):
        compile_ties(ties, ["a", "b", "c"])


def test_tied_fit_matches_the_reparametrised_fit_and_propagates_errors() -> None:
    x = np.linspace(0.0, 10.0, 30)
    y = 2.0 * x + 4.0 + 0.1 * np.sin(x * 7)
    r = tied_curve_fit(x, y, _line, [1.0, 0.0], ["", "2*a"], ["a", "b"])
    ref = curve_fit(x, y, lambda xx, p: p[0] * (xx + 2.0), [1.0])
    assert_allclose(r["params"], [ref["params"][0], 2 * ref["params"][0]], rtol=1e-6)
    assert_allclose(r["errors"], [ref["errors"][0], 2 * ref["errors"][0]], rtol=1e-4)
    assert r["constraints"] == ["", "2*a"]


def test_fit_route_applies_constraints() -> None:
    x = np.linspace(0.0, 10.0, 30)
    a = FIT_MODELS["Linear"]["paramNames"][0]
    body = {"model": "Linear", "x": x.tolist(), "y": (3 * x + 3).tolist(), "constraints": ["", a]}
    out = client.post("/api/fitting/fit", json=body)
    assert out.status_code == 200, out.text
    assert_allclose(out.json()["params"], [3.0, 3.0], rtol=1e-6)
    body["constraints"] = ["", "nope"]
    bad = client.post("/api/fitting/fit", json=body)
    assert bad.status_code == 422 and "unknown name" in bad.text
    body["constraints"] = ["", a]
    body["fixed"] = [False, True]
    both = client.post("/api/fitting/fit", json=body)
    assert both.status_code == 422 and "both held and tied" in both.text


@pytest.mark.parametrize("tied", [(3,), (1, 3)])
def test_tying_a_default_held_parameter_is_not_refused(tied: tuple[int, ...]) -> None:
    # SANS sphere holds parameters 1 and 3 unless the request says otherwise.
    spec = FIT_MODELS["SANS sphere"]
    ties = [""] * spec["nParams"]
    for i in tied:
        ties[i] = repr(float(spec["p0"][i]))
    held = default_fixed("SANS sphere", None, ties)
    assert held is not None and not any(held[i] for i in tied)
    x = np.linspace(0.01, 0.3, 40)
    p = [float(v) for v in spec["p0"]]
    y = evaluate("SANS sphere", x, p)
    res = client.post(
        "/api/fitting/fit",
        json={"model": "SANS sphere", "x": x.tolist(), "y": y.tolist(), "p0": p,
              "constraints": ties},
    )  # fmt: skip
    assert res.status_code == 200, res.text
    scripted = qz.fit_model("SANS sphere", x, y, p0=p, constraints=ties)
    assert_allclose(scripted["params"], res.json()["params"], rtol=1e-6)


@pytest.mark.parametrize("ties", [["", "", "qzp7"], ["", "", "qzp0"], ["", "2*a", "qzp1"],
                                  ["", "qzp2", "2*a"]])  # fmt: skip
def test_the_internal_placeholder_is_not_a_name(ties: list[str]) -> None:
    with pytest.raises(ValueError, match='unknown name "qzp'):
        compile_ties(ties, ["a", "b", "c"])


@pytest.mark.parametrize("scale", [1.0, 1e-8, 1e-10])
def test_error_of_a_reciprocal_tie_does_not_depend_on_units(scale: float) -> None:
    """rate = 1/tau: se(rate) = se(tau) / tau^2 by the delta method."""
    x = np.linspace(0.0, 3.0, 30) * scale
    y = 2.0 * np.exp(-x / scale) + 0.01 * np.sin(37.0 * np.arange(30))

    def model(t, p):  # type: ignore[no-untyped-def]
        return p[0] * np.exp(-t * p[2])

    out = tied_curve_fit(
        x, y, model, [2.0, scale, 1.0 / scale], ["", "", "1/tau"], ["A", "tau", "rate"])
    tau, errors = out["params"][1], out["errors"]
    assert errors[2] == pytest.approx(errors[1] / tau**2, rel=1e-4)
