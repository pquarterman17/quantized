"""Curve Fit's small-angle models smeared by a bound Q uncertainty (single and global fits)."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.fit_models import evaluate
from quantized.calc.fitting import curve_fit
from quantized.calc.sans_model_fit import fit_sans_model, smeared_curve

client = TestClient(app)
P0 = [0.01, 90.0, 3.0, 0.0, 0.01]
FIXED = [False, False, True, True, False]


def _data(radius: float = 100.0, dq_frac: float = 0.08, seed: int = 4):
    rng = np.random.default_rng(seed)
    q = np.geomspace(0.4 / radius, 12 / radius, 50)
    dq = dq_frac * q
    y = smeared_curve("SANS sphere", q, [0.01, radius, 3.0, 0.0, 0.02], dq)
    e = 0.04 * y
    return q, dq, y + rng.normal(0, e), e


def _body(q, y, e, **extra):
    return {
        "model": "SANS sphere",
        "x": q.tolist(),
        "y": y.tolist(),
        "dy": e.tolist(),
        "p0": P0,
        "fixed": FIXED,
        "scale_errors": False,
        "max_iter_per_param": 150,
        **extra,
    }


def test_curve_fit_smeared_equals_the_sans_window_fit_on_the_same_data() -> None:
    q, dq, y, e = _data()
    got = client.post(
        "/api/fitting/fit",
        json=_body(q, y, e, resolution=dq.tolist(), resolution_name="Qdev"),
    ).json()
    win = fit_sans_model("SANS sphere", q, y, e, dq, None, p0=P0, fixed=FIXED)
    assert got["smearing"] == "pinhole" and got["smearedBy"] == "Qdev"
    assert np.allclose(got["params"], win["params"], rtol=1e-9, atol=1e-12)
    assert np.allclose(got["yFit"], win["curve"], rtol=1e-9)
    assert got["chiSqRed"] == pytest.approx(win["chiSqRed"], rel=1e-9)


def test_same_equality_on_a_range_with_rows_left_out() -> None:
    q, dq, y, e = _data()
    keep = slice(8, 44)
    got = client.post(
        "/api/fitting/fit",
        json=_body(q[keep], y[keep], e[keep], resolution=dq[keep].tolist()),
    ).json()
    win = fit_sans_model("SANS sphere", q, y, e, dq, None, q[8], q[43], P0, FIXED)
    assert np.allclose(got["params"], win["params"], rtol=1e-9, atol=1e-12)


def test_without_a_resolution_curve_fit_is_what_it_was_and_says_not_smeared() -> None:
    q, _, y, e = _data()
    got = client.post("/api/fitting/fit", json=_body(q, y, e)).json()
    assert got["smearing"] == "none" and "smearedBy" not in got
    ref = curve_fit(
        q,
        y,
        lambda xx, pp: evaluate("SANS sphere", xx, pp),
        P0,
        weights=1 / e**2,
        fixed=FIXED,
        scale_errors=False,
        max_iter_per_param=150,
    )
    assert np.allclose(got["params"], ref["params"], rtol=1e-6, atol=1e-9)
    other = client.post(
        "/api/fitting/fit", json={"model": "Linear", "x": [1, 2, 3, 4], "y": [1, 2, 3, 4.1]}
    ).json()
    assert "smearing" not in other  # only a small-angle model says it


def test_slit_length_column_smears_by_its_largest_value() -> None:
    q = np.geomspace(1e-4, 3e-3, 40)
    y = smeared_curve("SANS sphere", q, [0.01, 1200.0, 3.0, 0.0, 0.0], None, 0.117)
    got = client.post(
        "/api/fitting/fit",
        json={
            "model": "SANS sphere",
            "x": q.tolist(),
            "y": y.tolist(),
            "p0": [0.01, 1100.0, 3.0, 0.0, 0.0],
            "fixed": [True, False, True, True, True],
            "resolution": [0.117] * 40,
            "resolution_kind": "slit",
            "resolution_name": "dQl",
        },
    ).json()
    assert got["smearing"] == "slit" and got["smearedBy"] == "dQl"
    assert got["params"][1] == pytest.approx(1200.0, rel=1e-3)


@pytest.mark.parametrize(
    "mutate",
    [
        {"model": "Linear"},  # not a small-angle model
        {"resolution": [0.1, 0.2]},  # wrong length
        {"x": [0.0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07]},  # Q = 0 cannot be smeared
    ],
)
def test_what_cannot_be_smeared_is_refused(mutate: dict) -> None:
    x = [0.01 * k for k in range(1, 9)]
    body = {
        "model": "SANS sphere",
        "x": x,
        "y": [1.0 / k for k in range(1, 9)],
        "resolution": [0.001] * 8,
    }
    r = client.post("/api/fitting/fit", json={**body, **mutate})
    assert r.status_code == 422


def test_global_fit_smears_each_dataset_by_its_own_resolution() -> None:
    sets = []
    for seed, frac in ((1, 0.05), (2, 0.1)):
        q, dq, y, e = _data(120.0, frac, seed)
        sets.append((q, dq, y, e))
    body = {
        "model": "SANS sphere",
        "datasets": [
            {
                "x": q.tolist(),
                "y": y.tolist(),
                "dy": e.tolist(),
                "resolution": dq.tolist(),
                "resolution_name": "dQ",
            }
            for q, dq, y, e in sets
        ],
        "constraints": [{"param_name": "radius (Å)", "datasets": [0, 1]}],
        "p0": [0.01, 110.0, 3.0, 0.0, 0.01],
        "fixed": FIXED,
    }
    r = client.post("/api/fitting/global", json=body)
    assert r.status_code == 200, r.text
    out = r.json()
    assert out["smearing"] == ["pinhole", "pinhole"] and out["smearedBy"] == ["dQ", "dQ"]
    plain = {
        **body,
        "datasets": [
            {k: v for k, v in d.items() if not k.startswith("resolution")} for d in body["datasets"]
        ],
    }
    off = client.post("/api/fitting/global", json=plain).json()
    assert off["smearing"] == ["none", "none"]
    radius = lambda o: o["params"][0][1]  # noqa: E731
    assert abs(radius(out) - 120.0) < abs(radius(off) - 120.0)
    assert abs(radius(out) - 120.0) < 1.0
