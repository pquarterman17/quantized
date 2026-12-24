"""Uncertainty propagation through a typed expression."""

from __future__ import annotations

import math

import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.errors import propagate_expression

client = TestClient(create_app())


def test_product_rule_and_contributions() -> None:
    r = propagate_expression("V / (I * e)", ["V", "I", "e"], [10, 2, 1], [0.1, 0.04, 0])
    assert r["value"] == pytest.approx(5.0)
    assert r["error"] == pytest.approx(5.0 * math.hypot(0.01, 0.02), rel=1e-6)
    assert r["contributions"].tolist() == pytest.approx([0.2, 0.8, 0.0])


def test_a_quantity_may_be_called_x_and_constants_and_functions_still_work() -> None:
    r = propagate_expression("exp(x) * pi + 1e2", ["x"], [0.0], [0.1])
    assert r["value"] == pytest.approx(math.pi + 100)
    assert r["error"] == pytest.approx(0.1 * math.pi, rel=1e-5)


@pytest.mark.parametrize(
    ("expression", "why"),
    [("a * b", "not one of the quantities"), ("a *", "expression"), ("x + a", "not one"),
     ("log(0 - a)", "undefined")],
)
def test_bad_expressions_are_refused(expression: str, why: str) -> None:
    res = client.post("/api/errors/propagate", json={
        "expression": expression, "quantities": [{"name": "a", "value": 1, "error": 0.1}]})
    assert res.status_code == 422
    assert why in res.json()["detail"]


def test_monte_carlo_reports_an_interval() -> None:
    res = client.post("/api/errors/propagate", json={
        "expression": "a^2", "method": "montecarlo",
        "quantities": [{"name": "a", "value": 3, "error": 0.1}]})
    out = res.json()
    assert res.status_code == 200, res.text
    assert out["error"] == pytest.approx(0.6, rel=0.05)
    assert out["ci"][0] < 9 < out["ci"][1]
    assert out["contributions"] == [1.0]


@pytest.mark.parametrize("expression", ["qzp0*a", "qzp3*a"])
def test_the_internal_placeholder_is_not_a_quantity(expression: str) -> None:
    res = client.post("/api/errors/propagate", json={
        "expression": expression, "quantities": [{"name": "a", "value": 2, "error": 0.1}]})
    assert res.status_code == 422
    assert "not one of the quantities" in res.json()["detail"]
