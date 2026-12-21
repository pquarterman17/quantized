"""Reflectometry workspace day-0 contract: the mock response validates against the
response model, expressions / per-sample stacks are refused (fail closed) on all
three routes until the backend lane lands them, and a normal fit's response
differs from before only by the new fields."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.reflectivity import parratt_refl
from quantized.routes.reflectivity_models import NOT_AVAILABLE, ReflFitResponse

client = TestClient(app)
FIX = Path(__file__).parent / "fixtures"


def _body() -> dict[str, Any]:
    q = np.linspace(0.01, 0.25, 80)
    r = parratt_refl(q, [[0, 0, 0, 0], [300, 4e-6, 0, 5], [0, 2.07e-6, 0, 3]])
    return {
        "parameters": [
            {"name": "L0.sld", "value": 0.0},
            {"name": "L1.thickness", "value": 290.0, "vary": True, "min": 200, "max": 400},
            {"name": "L1.sld", "value": 4e-6},
            {"name": "L1.roughness", "value": 5.0},
            {"name": "L2.sld", "value": 2.07e-6},
            {"name": "L2.roughness", "value": 3.0},
            {"name": "scale", "value": 1.0},
            {"name": "background", "value": 0.0},
        ],
        "channels": [{"q": q.tolist(), "r": r.tolist(), "dr": (0.05 * r).tolist()}],
    }


def test_mock_fit_validates_and_has_two_samples_by_two_spins() -> None:
    raw = json.loads((FIX / "refl_ws_mock_fit.json").read_text())
    assert (FIX / "refl_ws_mock_fit.json").stat().st_size < 60_000
    out = ReflFitResponse.model_validate(raw)
    assert sorted((c.set, c.spin) for c in out.curves) == [
        ("S1", "+"), ("S1", "-"), ("S2", "+"), ("S2", "-")]
    assert {p.set for p in out.sld_profiles} == {"S1", "S2"}
    assert any(p.derived for p in out.parameters)


@pytest.mark.parametrize("route", ["fit", "fit/job", "dream"])
@pytest.mark.parametrize("edit", ["expr", "stack"])
def test_expressions_and_stacks_are_refused_for_now(route: str, edit: str) -> None:
    body = _body()
    if edit == "expr":
        body["parameters"][1] = {"name": "L1.sld", "value": 4e-6, "expr": "L1.thickness*2"}
    else:
        body["channels"][0]["stack"] = "S2"
    resp = client.post(f"/api/reflectivity/{route}", json=body)
    assert resp.status_code == 422
    assert resp.json()["detail"] == NOT_AVAILABLE


def test_bad_stack_name_is_a_schema_error() -> None:
    body = _body()
    body["channels"][0]["stack"] = "S9"
    assert client.post("/api/reflectivity/fit", json=body).status_code == 422


def test_normal_fit_response_only_gains_the_new_fields() -> None:
    from quantized.calc.refl_fit import fit_reflectivity
    from quantized.routes._payload import to_jsonable

    body = _body()
    resp = client.post("/api/reflectivity/fit", json=body)
    assert resp.status_code == 200, resp.text
    got = resp.json()
    direct = to_jsonable(fit_reflectivity(
        [{**p, "tie": None} if "tie" not in p else p for p in body["parameters"]],
        body["channels"]))
    new_curve = {"set", "chi2", "n_points"}
    new_param = {"derived", "expr"}
    assert set(got) == set(direct)
    for c in got["curves"]:
        assert c["set"] == "S1" and c["n_points"] == len(c["q"])
        assert c["chi2"] == pytest.approx(sum(x * x for x in c["residual"]), rel=1e-9)
        assert not (set(c) - new_curve) - set(direct["curves"][0])
    assert got["chi2"] == pytest.approx(got["curves"][0]["chi2"], rel=1e-9)
    assert all(p["derived"] is False and p["expr"] is None for p in got["parameters"])
    assert [p["name"] for p in got["parameters"]] == [p["name"] for p in direct["parameters"]]
    for g, d in zip(got["parameters"], direct["parameters"], strict=True):
        assert {k: v for k, v in g.items() if k not in new_param} == {
            k: v for k, v in d.items() if k not in new_param}
    assert all(p["set"] == "S1" for p in got["sld_profiles"])
