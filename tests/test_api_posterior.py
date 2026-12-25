"""The posterior route: a proposal that mixes, holds, errors, and the job."""

from __future__ import annotations

import time

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.fit_bootstrap import PosteriorCancelled, fit_posterior
from quantized.calc.fitting import curve_fit
from quantized.routes import fitting_posterior

client = TestClient(create_app())

_X = np.linspace(0.0, 10.0, 80)
# A large slope beside a small offset: one step size cannot suit both.
_Y = 500.0 * _X + 0.5 + np.random.default_rng(1).normal(0.0, 1.0, _X.size)


def _line(x: np.ndarray, p: np.ndarray) -> np.ndarray:
    return p[0] * x + p[1]


def test_the_proposal_mixes_for_parameters_of_very_different_size() -> None:
    r = fit_posterior(_X, _Y, _line, [500, 0], num_steps=8000, burn_in=1000)
    assert 0.15 < r["accept_rate"] < 0.5
    assert r["ci95Low"][0] < 500.0 < r["ci95High"][0]
    assert r["diagnostic"]["r_hat"].max() < 1.1
    assert r["correlation"][0, 1] < -0.7


@pytest.mark.parametrize("scale_dy", [False, True])
@pytest.mark.parametrize("dy", [0.1, 1.0, 10.0])  # 10x too small, right, 10x too large
def test_interval_widths_follow_the_weighting_mode(dy: float, scale_dy: bool) -> None:
    sigma = np.full(_X.size, dy)
    want = curve_fit(_X, _Y, _line, [500, 0], weights=1 / sigma**2, scale_errors=scale_dy)
    r = fit_posterior(_X, _Y, _line, [500, 0], dy=sigma, scale_dy=scale_dy,
                      num_steps=20000, burn_in=1000)
    assert 0.15 <= r["accept_rate"] <= 0.5
    assert not r["warnings"]
    half = (r["ci68High"] - r["ci68Low"]) / 2
    assert half == pytest.approx(want["errors"], rel=0.15)
    again = fit_posterior(_X, _Y, _line, [500, 0], dy=sigma, scale_dy=scale_dy,
                          num_steps=20000, burn_in=1000)
    assert np.array_equal(r["samples"], again["samples"])


def test_held_parameters_are_not_sampled_and_dy_sets_the_noise() -> None:
    r = fit_posterior(_X, _Y, _line, [500, 0.5], fixed=[False, True],
                      dy=np.full(_X.size, 2.0), num_steps=4000, burn_in=500)
    assert set(r["samples"][:, 1].tolist()) == {0.5}
    assert r["free"] == [True, False]
    assert r["noise_sigma"] == 2.0


def test_abort_stops_the_sampling() -> None:
    with pytest.raises(PosteriorCancelled):
        fit_posterior(_X, _Y, _line, [500, 0], abort_check=lambda: True)


def _body(**extra: object) -> dict[str, object]:
    return {"model": "Linear", "x": _X.tolist(), "y": _Y.tolist(), "p0": [500, 0],
            "num_steps": 2000, "burn_in": 200,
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


def test_the_uncancellable_route_refuses_a_long_run_and_the_job_takes_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(fitting_posterior, "POSTERIOR_SYNC_MAX_WORK", 2000 * _X.size - 1)
    res = client.post("/api/fitting/posterior", json=_body())
    assert res.status_code == 422 and "/posterior/job" in res.text
    assert "job_id" in client.post("/api/fitting/posterior/job", json=_body()).json()
