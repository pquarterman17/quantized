"""POST /api/reflectivity/dream/estimate: the size and time of a DREAM run, before it is queued."""

from __future__ import annotations

import time
from typing import Any

import numpy as np
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.reflectivity import parratt_refl

client = TestClient(app)
LAYERS = [[0.0, 0.0, 0.0, 0.0], [200.0, 4e-6, 0.0, 5.0], [0.0, 2.07e-6, 0.0, 3.0]]


def _body(
    points: int = 100, channels: int = 1, resolution: float = 0.0, **over: Any
) -> dict[str, Any]:
    q = np.linspace(0.01, 0.2, points)
    r = parratt_refl(q, LAYERS)
    ch: dict[str, Any] = {"q": q.tolist(), "r": r.tolist(), "dr": (0.02 * r).tolist()}
    if resolution:
        ch["resolution"] = resolution
    body: dict[str, Any] = {
        "parameters": [
            {"name": "L0.sld", "value": 0.0},
            {"name": "L1.thickness", "value": 200.0, "vary": True, "min": 150.0, "max": 250.0},
            {"name": "L1.sld", "value": 4e-6, "vary": True, "min": 3e-6, "max": 5e-6},
            {"name": "L1.roughness", "value": 5.0, "vary": True, "min": 1.0, "max": 9.0},
            {"name": "L2.sld", "value": 2.07e-6},
            {"name": "L2.roughness", "value": 3.0},
        ],
        "channels": [ch] * channels,
        "centre": {"L1.thickness": 200.0, "L1.sld": 4e-6},
        "samples": 3000, "burn": 50, "pop": 5, "seed": 3, "band_draws": 20,
    }
    body.update(over)
    return body


def test_the_estimate_carries_the_samplers_own_sizes() -> None:
    body = _body(samples=300, burn=20, pop=5, band_draws=20)
    r = client.post("/api/reflectivity/dream/estimate", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    plan = client.post("/api/reflectivity/dream", json=body).json()["plan"]
    for k in ("n_free", "n_chains", "n_generations", "n_evaluations"):
        assert out[k] == plan[k]
    assert out["eval_units"] > 0 and out["seconds"] > 0 and out["deadline_s"] == 300.0
    assert out["reaches_deadline"] is False


def test_more_curves_cost_more_and_a_request_dream_would_refuse_is_refused_the_same_way() -> None:
    one = client.post("/api/reflectivity/dream/estimate", json=_body(channels=1)).json()
    many = client.post("/api/reflectivity/dream/estimate", json=_body(channels=8)).json()
    assert many["eval_units"] > 2 * one["eval_units"] and many["seconds"] > 2 * one["seconds"]
    bad = _body(samples=100, burn=0, pop=20)
    refused = client.post("/api/reflectivity/dream/estimate", json=bad)
    assert refused.status_code == 422
    dream = client.post("/api/reflectivity/dream", json=bad)
    assert refused.json()["detail"] == dream.json()["detail"]


def test_a_huge_run_says_it_would_be_cut_at_the_limit() -> None:
    body = _body(points=600, channels=24, resolution=0.02, samples=20_000, burn=200)
    big = client.post("/api/reflectivity/dream/estimate", json=body)
    if big.status_code == 422:  # over the evaluation cap: refused outright, with the sentence
        assert "limit" in big.json()["detail"]
        return
    assert big.json()["reaches_deadline"] is True


RUNS = [(100, 1, 0.0), (200, 4, 0.02), (400, 8, 0.0), (50, 1, 0.0), (800, 2, 0.02), (300, 12, 0.0)]


def test_the_estimate_is_the_right_size_against_a_real_run() -> None:
    """The estimate's constants are one machine's, so a loaded or slow CI runner is slower by one
    common factor (5 times, seen 2026-12-22). That factor is the median of real / estimate and may
    be up to 16; what the estimate must get right, every case within 4 times of it, is how the
    cost grows with points, curves and resolution."""
    ratios = [_real_over_estimate(*run) for run in RUNS]
    speed = float(np.median(ratios))
    assert 1 / 16 <= speed <= 16, ratios
    assert all(speed / 4 <= r <= speed * 4 for r in ratios), ratios


def _real_over_estimate(points: int, channels: int, resolution: float) -> float:
    body = _body(points=points, channels=channels, resolution=resolution)
    e = client.post("/api/reflectivity/dream/estimate", json=body).json()
    est = e["seconds"]
    started = time.monotonic()
    job = client.post("/api/reflectivity/dream", json=body).json()["job_id"]
    while client.get(f"/api/jobs/{job}").json()["status"] not in ("done", "error", "cancelled"):
        time.sleep(0.05)
    real = time.monotonic() - started
    print(f"points={points} channels={channels} res={resolution}: estimate {est:.1f} s, "
          f"real {real:.1f} s, units {e['eval_units']}, evaluations {e['n_evaluations']}")
    return real / est
