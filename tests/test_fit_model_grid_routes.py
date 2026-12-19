"""The ODE / convolution fits' curve on a finer grid (routes/fitting_models.py).

They call the very function the fit evaluated, so on the fit's own X they reproduce its
``yFit`` exactly, and between those points they are the same model, not a re-discretisation.
"""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import create_app
from quantized.calc.fit_convolve import convolve_model
from quantized.calc.fit_models import evaluate
from quantized.calc.fit_models_ode import ode_model_curve

client = TestClient(create_app())


def _grid(x: np.ndarray, n: int = 400) -> list[float]:
    return np.unique(np.concatenate([np.linspace(x.min(), x.max(), n), x])).tolist()


def test_ode_grid_matches_the_fit_at_its_rows_and_the_solver_between() -> None:
    t = np.linspace(0, 5, 12)
    y = 2 * np.exp(-0.5 * t)
    fit = client.post(
        "/api/fitting/ode-fit", json={"x": t.tolist(), "y": y.tolist(), "model": "first_order"}
    ).json()
    grid = _grid(t)
    got = client.post(
        "/api/fitting/ode-grid",
        json={"x": t.tolist(), "model": "first_order", "params": fit["params"], "grid": grid},
    ).json()["yFit"]
    at_rows = np.interp(t, grid, got)
    assert at_rows == pytest.approx(fit["yFit"], rel=1e-9)
    assert got == pytest.approx(
        ode_model_curve("first_order", grid, fit["params"]).tolist(), rel=1e-12
    )
    assert got[1] == pytest.approx(
        2 * np.exp(-0.5 * grid[1]), rel=1e-4
    )  # smooth: between the rows too


def test_ode_grid_starts_where_the_fit_started() -> None:
    # A grid that begins after the first fitted x must not move the initial condition.
    t = np.linspace(0, 5, 12)
    p = [0.5, 2.0]
    late = client.post(
        "/api/fitting/ode-grid",
        json={"x": t.tolist(), "model": "first_order", "params": p, "grid": [1.0, 2.0, 3.0]},
    ).json()["yFit"]
    assert late == pytest.approx(
        (2.0 * np.exp(-0.5 * np.array([1.0, 2.0, 3.0]))).tolist(), rel=1e-4
    )


def test_convolution_grid_matches_the_fit_at_its_rows() -> None:
    x = np.linspace(-5, 5, 41)
    y = np.exp(-0.5 * x**2) + 0.01
    fit = client.post(
        "/api/fitting/convolution-fit",
        json={"x": x.tolist(), "y": y.tolist(), "model": "Gaussian", "sigma": 0.4},
    ).json()
    params = fit["params"][: len(fit["paramNames"])]
    grid = _grid(x)
    got = client.post(
        "/api/fitting/convolution-grid",
        json={
            "x": x.tolist(),
            "model": "Gaussian",
            "params": params,
            "sigma": fit["instrumentSigma"],
            "grid": grid,
        },
    ).json()["yFit"]
    assert np.interp(x, grid, got) == pytest.approx(fit["yFit"], rel=1e-9, abs=1e-12)
    assert len(got) == len(grid)


def test_convolve_model_at_reads_the_same_curve_elsewhere() -> None:
    x = np.linspace(0, 10, 21)
    p = np.array([1.0, 5.0, 1.0, 0.0])

    def fn(xx: np.ndarray, pp: np.ndarray) -> np.ndarray:
        return evaluate("Gaussian", xx, pp)

    rows = convolve_model(fn, x, p, sigma=0.5)
    again = convolve_model(fn, x, p, sigma=0.5, at=x)
    assert again == pytest.approx(rows, rel=0, abs=0)
    with pytest.raises(ValueError, match="finite"):
        convolve_model(fn, x, p, sigma=0.5, at=[1.0, float("nan")])


def test_grid_routes_fail_closed() -> None:
    body = {"x": [0.0, 1.0, 2.0], "params": [1.0], "grid": [0.0, 1.0]}
    assert client.post("/api/fitting/ode-grid", json={**body, "model": "nope"}).status_code == 422
    assert (
        client.post(
            "/api/fitting/convolution-grid", json={**body, "model": "nope", "sigma": 1}
        ).status_code
        == 422
    )
    assert (
        client.post("/api/fitting/convolution-grid", json={**body, "model": "Linear"}).status_code
        == 422
    )  # no instrument
    assert (
        client.post(
            "/api/fitting/ode-grid", json={**body, "model": "first_order", "grid": [0.0]}
        ).status_code
        == 422
    )
