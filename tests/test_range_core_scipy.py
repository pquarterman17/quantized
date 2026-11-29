"""The subset range of every analysis (owner decision, 2026-11-29), pinned against scipy.

The frontend sends a range's rows only (Peaks: x/y of the subset). Two facts are pinned here
on exactly that subset (smoothing data: tests/fixtures/wire/range_core.json, shared with vitest):

* the peak finder and the simultaneous fit report what scipy reports on the subset (find_peaks,
  curve_fit), and differ from the whole data's;
* the new-column rule's smoothing values (scipy savgol on the subset's rows) are the fixture the
  frontend helper places on source rows, blank elsewhere.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit
from scipy.signal import find_peaks, savgol_filter

from quantized.app import app

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "range_core.json"


def _gauss(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return h * np.exp(-0.5 * ((x - c) / w) ** 2)


def _spectrum() -> tuple[np.ndarray, np.ndarray]:
    x = np.linspace(0.0, 60.0, 241)
    y = _gauss(x, 100.0, 15.0, 1.0) + _gauss(x, 60.0, 30.0, 1.2) + _gauss(x, 80.0, 45.0, 1.1) + 2.0
    return x, y


LO, HI = 25.0, 50.0  # keeps the peaks at 30 and 45, drops the one at 15


def test_find_over_a_range_is_scipy_on_the_same_points() -> None:
    x, y = _spectrum()
    keep = (x >= LO) & (x <= HI)
    xs, ys = x[keep], y[keep]
    got = client.post("/api/peaks/find", json={"x": xs.tolist(), "y": ys.tolist()}).json()["peaks"]
    idx, _ = find_peaks(ys, prominence=10.0)
    assert len(got) == len(idx) == 2
    assert [p["center"] for p in got] == pytest.approx(xs[idx].tolist(), abs=xs[1] - xs[0])
    assert all(LO <= p["center"] <= HI for p in got)
    whole = client.post("/api/peaks/find", json={"x": x.tolist(), "y": y.tolist()}).json()["peaks"]
    assert len(whole) == 3


def test_simultaneous_fit_over_a_range_is_curve_fit_on_the_same_points() -> None:
    x, y = _spectrum()
    keep = (x >= LO) & (x <= HI)
    xs, ys = x[keep], y[keep]
    seeds = [
        {"center": 30.0, "fwhm": 2.8, "height": 58.0},
        {"center": 45.0, "fwhm": 2.6, "height": 78.0},
    ]
    body = {
        "x": xs.tolist(), "y": ys.tolist(), "peaks": seeds, "model": "Gaussian", "bg_degree": 0,
    }
    fit = client.post("/api/peaks/fit-multi", json=body).json()

    def model(t: np.ndarray, c1: float, a1: float, w1: float,
              c2: float, a2: float, w2: float, b: float) -> np.ndarray:
        return _gauss(t, a1, c1, w1) + _gauss(t, a2, c2, w2) + b

    popt, _ = curve_fit(model, xs, ys, p0=[30, 58, 1.2, 45, 78, 1.1, 2])
    centers = sorted(p["center"] for p in fit["peaks"])
    assert centers == pytest.approx([popt[0], popt[3]], abs=1e-3)
    ordered = sorted(fit["peaks"], key=lambda p: p["center"])
    heights = [p["height"] for p in ordered]
    assert heights == pytest.approx([popt[1], popt[4]], rel=1e-3)
    assert fit["R2"] == pytest.approx(1.0, abs=1e-6)


def test_the_smoothing_fixture_is_scipy_savgol_on_the_subset() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    y = np.asarray(fx["y"], dtype=float)
    rows = np.asarray(fx["subsetRows"], dtype=int)
    wanted = [r for r in range(fx["rangeFrom"], fx["rangeTo"] + 1) if r not in fx["excludedRows"]]
    assert rows.tolist() == wanted
    expected = savgol_filter(y[rows], fx["window"], fx["order"])
    assert fx["smoothed"] == pytest.approx(expected.tolist(), abs=1e-12)
