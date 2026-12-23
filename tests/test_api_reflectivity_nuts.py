"""POST /api/reflectivity/dream with method nuts: the same job route, a method field."""

from __future__ import annotations

import time
from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.reflectivity import parratt_refl

client = TestClient(app)
LAYERS = [[0.0, 0.0, 0.0, 0.0], [200.0, 4e-6, 0.0, 5.0], [0.0, 2.07e-6, 0.0, 3.0]]


def _body(**over: Any) -> dict[str, Any]:
    q = np.linspace(0.01, 0.2, 60)
    r = parratt_refl(q, LAYERS)
    rng = np.random.default_rng(2)
    dr = 0.04 * r + 1e-7
    body: dict[str, Any] = {
        "parameters": [
            {"name": "L0.sld", "value": 0.0},
            {"name": "L1.thickness", "value": 200.0, "vary": True, "min": 150.0, "max": 250.0},
            {"name": "L1.sld", "value": 4e-6, "vary": True, "min": 3e-6, "max": 5e-6},
            {"name": "L1.roughness", "value": 5.0, "vary": True, "min": 0.0, "max": 12.0},
            {"name": "L2.sld", "value": 2.07e-6}, {"name": "L2.roughness", "value": 3.0}],
        "channels": [{"q": q.tolist(), "r": (r + rng.normal(0, dr)).tolist(),
                      "dr": dr.tolist()}],
        "band_draws": 10,
    }
    body.update(over)
    return body


def _result(job_id: str) -> dict[str, Any]:
    end = time.monotonic() + 180
    while time.monotonic() < end:
        snap = client.get(f"/api/jobs/{job_id}").json()
        if snap["status"] in ("done", "error", "cancelled"):
            assert snap["status"] == "done", snap
            res: dict[str, Any] = client.get(f"/api/jobs/{job_id}/result").json()["result"]
            return res
        time.sleep(0.05)
    raise AssertionError("timed out")


def test_method_nuts_runs_the_gradient_sampler_and_dream_stays_the_default() -> None:
    got = client.post("/api/reflectivity/dream", json=_body(method="nuts", samples=800,
                                                            chains=4, warmup=150, seed=1))
    assert got.status_code == 200 and got.json()["plan"]["method"] == "nuts"
    res = _result(got.json()["job_id"])
    assert res["method"] == "nuts" and res["convergence"]["n_chains"] == 4
    assert {"median", "interval68", "interval95", "rhat", "ess_bulk"} <= set(res["parameters"][0])
    plain = client.post("/api/reflectivity/dream", json=_body(samples=2000, burn=20, pop=2))
    assert plain.status_code == 200 and "method" not in _result(plain.json()["job_id"])
    bad = client.post("/api/reflectivity/dream", json=_body(method="hmc"))
    assert bad.status_code == 422


def test_method_importance_answers_with_its_pareto_k_and_state() -> None:
    got = client.post("/api/reflectivity/dream", json=_body(method="importance", seed=1))
    assert got.status_code == 200 and got.json()["plan"]["method"] == "importance"
    res = _result(got.json()["job_id"])
    cv = res["convergence"]
    assert res["method"] == "importance" and cv["converged"] and cv["state"] == "good"
    assert cv["pareto_k"] < 0.7 and cv["ess"] > 400
    assert res["r_bands"] and res["sld_bands"]
