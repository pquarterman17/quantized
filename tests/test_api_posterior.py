"""The posterior route: a proposal that mixes, holds, errors, and the job."""

from __future__ import annotations

import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.fit_bootstrap import PosteriorCancelled, fit_posterior

client = TestClient(create_app())

_X = np.linspace(0.0, 10.0, 80)
# A large slope beside a small offset: one step size cannot suit both.
_Y = 500.0 * _X + 0.5 + np.random.default_rng(1).normal(0.0, 1.0, _X.size)


def _line(x: np.ndarray, p: np.ndarray) -> np.ndarray:
    return p[0] * x + p[1]


def test_covariance_proposal_mixes_where_the_uniform_one_does_not() -> None:
    bad = fit_posterior(_X, _Y, _line, [500, 0], num_steps=4000, burn_in=500)
    good = fit_posterior(_X, _Y, _line, [500, 0], num_steps=8000, burn_in=1000,
                         proposal="covariance")
    assert bad["accept_rate"] < 0.15
    assert any("acceptance rate" in w for w in bad["warnings"])
    assert 0.15 < good["accept_rate"] < 0.5
    assert good["ci95Low"][0] < 500.0 < good["ci95High"][0]
    assert good["diagnostic"]["r_hat"].max() < 1.1
    assert good["correlation"][0, 1] < -0.7


def test_held_parameters_are_not_sampled_and_dy_sets_the_noise() -> None:
    r = fit_posterior(_X, _Y, _line, [500, 0.5], fixed=[False, True], proposal="covariance",
                      dy=np.full(_X.size, 2.0), num_steps=4000, burn_in=500)
    assert set(r["samples"][:, 1].tolist()) == {0.5}
    assert r["free"] == [True, False]
    assert r["noise_sigma"] == 2.0


def test_abort_stops_the_sampling() -> None:
    with pytest.raises(PosteriorCancelled):
        fit_posterior(_X, _Y, _line, [500, 0], abort_check=lambda: True)


def _body(**extra: object) -> dict[str, object]:
    return {"model": "Linear", "x": _X.tolist(), "y": _Y.tolist(), "p0": [500, 0],
            "num_steps": 2000, "burn_in": 200, "proposal": "covariance",
            "max_samples": 100, **extra}


def test_job_route_returns_thinned_samples_and_names() -> None:
    job = client.post("/api/fitting/posterior/job", json=_body()).json()["job_id"]
    for _ in range(200):
        if client.get(f"/api/jobs/{job}").json()["status"] in ("done", "error"):
            break
        time.sleep(0.05)
    out = client.get(f"/api/jobs/{job}/result").json()["result"]
    assert len(out["samples"]) <= 100
    assert len(out["paramNames"]) == 2


def test_refusals() -> None:
    res = client.post("/api/fitting/posterior", json=_body(burn_in=5000))
    assert res.status_code == 422 and "burn_in" in res.text
    res = client.post("/api/fitting/posterior", json=_body(fixed=[True, True]))
    assert res.status_code == 422 and "nothing to sample" in res.text
    assert client.post("/api/fitting/posterior", json=_body(p0=[1])).status_code == 422
