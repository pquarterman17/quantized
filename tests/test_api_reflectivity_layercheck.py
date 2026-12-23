"""The "do I need this?" routes and the ranking of saved fits."""

from __future__ import annotations

import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_rank import RankRefused, rank_fits

client = TestClient(app)


def _p(name: str, v: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": v, **kw}


def _film(oxide: float) -> list[dict[str, Any]]:
    return [_p("L0.sld", 0.0), _p("L1.thickness", 300.0, vary=True, min=250.0, max=350.0),
            _p("L1.sld", 9.4e-6, vary=True, min=8e-6, max=10.5e-6),
            _p("L1.roughness", 6.0, vary=True, min=1.0, max=12.0),
            _p("L2.thickness", oxide, vary=True, min=0.0, max=50.0),
            _p("L2.sld", 3.47e-6, vary=True, min=2.5e-6, max=4.5e-6),
            _p("L2.roughness", 3.0, vary=True, min=0.0, max=8.0),
            _p("L3.sld", 2.07e-6), _p("L3.roughness", 2.0, vary=True, min=0.0, max=8.0)]


def _data(truth: list[dict[str, Any]], seed: int = 1, q1: float = 0.22) -> list[dict[str, Any]]:
    q = np.linspace(0.01, q1, 90)
    ch = [{"q": q.tolist(), "r": [1.0] * q.size, "dr": [1.0] * q.size, "resolution": 0.02}]
    m = np.array(evaluate_reflectivity([{**p, "vary": False} for p in truth], ch)
                 ["curves"][0]["model"])
    sig = 0.03 * m + 1e-7
    ch[0]["r"] = (m + np.random.default_rng(seed).normal(0, sig)).tolist()
    ch[0]["dr"] = sig.tolist()
    return ch


def _wait(job_id: str) -> dict[str, Any]:
    end = time.monotonic() + 120
    while time.monotonic() < end:
        snap: dict[str, Any] = client.get(f"/api/jobs/{job_id}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            return snap
        time.sleep(0.05)
    raise AssertionError("timed out")


def test_the_preview_says_what_goes_and_a_part_that_cannot_be_asked_is_a_422() -> None:
    truth = _film(25.0)
    body = {"parameters": truth, "channels": _data(truth), "part": {"kind": "layer", "layer": 2}}
    out = client.post("/api/reflectivity/layercheck/preview", json=body)
    assert out.status_code == 200
    got = out.json()
    assert got["what"] == "layer 2" and got["values_removed"] == 3 and len(got["starts"]) == 1
    bad = client.post("/api/reflectivity/layercheck/preview",
                      json={**body, "part": {"kind": "layer", "layer": 3}})
    assert bad.status_code == 422 and "not a film layer" in bad.json()["detail"]
    lack = client.post("/api/reflectivity/layercheck/preview",
                       json={**body, "part": {"kind": "zero"}})
    assert lack.status_code == 422


def test_the_check_runs_as_a_job_and_its_result_is_the_verdict() -> None:
    truth = _film(25.0)
    body = {"parameters": truth, "channels": _data(truth), "part": {"kind": "layer", "layer": 2}}
    job = client.post("/api/reflectivity/layercheck/job", json=body).json()["job_id"]
    snap = _wait(job)
    assert snap["status"] == "done"
    res = client.get(f"/api/jobs/{job}/result").json()["result"]
    assert res["verdict"]["state"] == "supported" and res["verdict"]["kind"] == "quick"
    assert res["table"][0]["label"] == "chi-squared"


def test_ranking_fits_of_one_data_set_and_refusing_other_data() -> None:
    truth = _film(25.0)
    data = _data(truth)
    with_ox, without = _film(25.0), [p for p in _film(25.0) if not p["name"].startswith("L2.")]
    without = [{**p, "name": p["name"].replace("L3.", "L2.")} for p in without]
    out = rank_fits([
        {"name": "with oxide", "parameters": with_ox, "channels": data, "weighting": "dr"},
        {"name": "without", "parameters": without, "channels": data, "weighting": "dr"},
    ])
    assert out["ranking"][0]["name"] == "with oxide" and out["ranking"][1]["state"] == "worse"
    assert abs(sum(r["weight"] for r in out["ranking"]) - 1.0) < 1e-12
    shorter = _data(truth, q1=0.18)
    with pytest.raises(RankRefused, match="different Q ranges"):
        rank_fits([{"name": "a", "parameters": with_ox, "channels": data, "weighting": "dr"},
                   {"name": "b", "parameters": with_ox, "channels": shorter, "weighting": "dr"}])
    with pytest.raises(RankRefused, match="weighting"):
        rank_fits([{"name": "a", "parameters": with_ox, "channels": data, "weighting": "dr"},
                   {"name": "b", "parameters": with_ox, "channels": data, "weighting": "log"}])
    api = client.post("/api/reflectivity/layercheck/rank/job", json={
        "fits": [{"name": "a", "parameters": with_ox, "channels": data},
                 {"name": "b", "parameters": with_ox, "channels": shorter}]})
    assert api.status_code == 422 and "Q ranges" in api.json()["detail"]


def test_the_limits_route_gives_the_range_the_check_can_judge_in() -> None:
    got = client.get("/api/reflectivity/layercheck/limits").json()
    assert got["judge_range"] == [0.33, 3.0]
