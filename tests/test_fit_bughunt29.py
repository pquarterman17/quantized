"""Bug-hunt 29 fixes: one collapsed-range predicate on every fit entry point, a held shared
start that is never averaged, and a bound diagnosis judged on the parameter's own scale."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized import api
from quantized.app import app
from quantized.calc.batch_fit import batch_fit
from quantized.calc.fit_holds import check_collapsed_bounds, check_start_rows
from quantized.calc.fit_models import evaluate

client = TestClient(app)
X = np.linspace(0.0, 4.0, 25)
Y = 2.0 * X + 1.0
SHARE_M = [{"param_name": "m", "datasets": [0, 1]}]
WORDS = "m: min equals max (2), which leaves nothing to fit; tick Hold"


def _collapsed(**extra: Any) -> dict[str, Any]:
    return {"x": X.tolist(), "y": Y.tolist(), "lower": [2.0, None], "upper": [2.0, None], **extra}


# -- F-A: the same refusal on every single-fit entry point ---------------------------------------


def test_fit_route_refuses_a_free_row_with_min_equal_max() -> None:
    r = client.post("/api/fitting/fit", json=_collapsed(model="Linear", p0=[2.0, 0.0]))
    assert r.status_code == 422
    assert WORDS in r.json()["detail"]


def test_equation_route_refuses_it_in_the_same_words() -> None:
    r = client.post("/api/fitting/equation/fit", json=_collapsed(equation="m*x+b"))
    assert r.status_code == 422
    assert WORDS in r.json()["detail"]


def test_a_held_row_with_min_equal_max_still_fits() -> None:
    r = client.post("/api/fitting/fit", json=_collapsed(
        model="Linear", p0=[2.0, 0.0], fixed=[True, False]))
    assert r.status_code == 200, r.text
    assert r.json()["params"][0] == 2.0
    r = client.post("/api/fitting/equation/fit", json=_collapsed(
        equation="m*x+b", guesses=[2.0, 0.0], fixed=[True, False]))
    assert r.status_code == 200, r.text


def test_the_python_api_and_batch_fit_refuse_it_too() -> None:
    with pytest.raises(ValueError, match="min equals max"):
        api.fit_model("Linear", X, Y, p0=[2.0, 0.0], lower=[2.0, None], upper=[2.0, None])
    with pytest.raises(ValueError, match="min equals max"):
        batch_fit(
            [(X, Y)], lambda x, p: evaluate("Linear", x, p), [2.0, 0.0],
            lower=[2.0, -np.inf], upper=[2.0, np.inf], model_name="Linear",
        )
    # the helper keeps both predicates: collapsed first, then a held start outside its box
    check_start_rows(["m"], [2.0], [True], [2.0], [2.0])
    with pytest.raises(ValueError, match="held at 3"):
        check_start_rows(["m"], [3.0], [True], [2.0], [2.0])
    check_collapsed_bounds(None, None, None)


# -- F-B: a held shared parameter keeps ONE typed value -----------------------------------------


def _global(**body: Any) -> Any:
    series = [{"x": X.tolist(), "y": (s * X + 1.0).tolist()} for s in (2.0, 2.4)]
    return client.post("/api/fitting/global", json={
        "model": "Linear", "datasets": series, "constraints": SHARE_M, **body})


def test_a_held_shared_parameter_with_different_starts_is_refused() -> None:
    r = _global(fixed=[True, False], p0=[[5.0, None], [7.0, None]])
    assert r.status_code == 422
    detail = r.json()["detail"]
    assert "m is shared and held" in detail and "5, 7" in detail


def test_one_held_start_for_the_shared_parameter_is_kept_exactly() -> None:
    for p0 in ([5.0, None], [[5.0, None], [5.0, None]]):
        r = _global(fixed=[True, False], p0=p0)
        assert r.status_code == 200, r.text
        assert [row[0] for row in r.json()["params"]] == [5.0, 5.0]
    # a typed start on one dataset and a blank on the other is not one value either
    assert _global(fixed=[True, False], p0=[[5.0, None], [None, None]]).status_code == 422


def test_free_shared_parameters_may_start_apart() -> None:
    assert _global(p0=[[5.0, None], [7.0, None]]).status_code == 200


# -- F-C: "ended on its lower bound" is judged on the parameter's own scale ---------------------


def _rate_series(c: float) -> dict[str, Any]:
    x = np.linspace(0.0, 10.0, 21)
    return {"x": x.tolist(), "y": (3e-8 * x + c).tolist()}


def test_a_small_scale_parameter_well_inside_its_box_is_not_called_pinned() -> None:
    r = client.post("/api/fitting/global", json={
        "model": "Linear", "datasets": [_rate_series(1.0), _rate_series(2.0)],
        "constraints": [], "lower": [0.0, None], "upper": [1e-3, None],
        "p0": [5e-8, 1.0], "max_iter": 15})
    assert r.status_code == 200, r.text
    out = r.json()
    for k in (0, 1):
        # not on the bound: the old 1e-6 absolute window said so for values below 1e-6
        assert 0.0 < out["params"][k][0] < 1e-5
    assert not any("ended on its" in w for w in out["warnings"])


def test_a_parameter_actually_on_its_bound_is_still_named() -> None:
    from quantized.calc.global_fit_diagnosis import unconverged_reasons

    idx = np.array([[0, 1]])
    lines = unconverged_reasons(
        "stop", ["m", "b"], np.array([0.0, 4.0]), np.array([0.0, -np.inf]),
        np.array([1e-3, np.inf]), idx, 0, [0, 1], np.array([5e-8, 1.0]))
    assert any("parameter m (series 1) ended on its lower bound 0" in s for s in lines)
    # a value 5e-7 inside a 1e-3 box is not
    lines = unconverged_reasons(
        "stop", ["m", "b"], np.array([5e-7, 4.0]), np.array([0.0, -np.inf]),
        np.array([1e-3, np.inf]), idx, 0, [0, 1], np.array([5e-8, 1.0]))
    assert not any("ended on its" in s for s in lines)
