"""The subset range of the signal transforms, pinned against scipy / numpy.

The frontend sends the subset's rows only (Signal Processing and Resample read the analysis view
through the range). Every number below is computed independently on exactly those rows, and the
fixture shared with vitest (tests/fixtures/wire/range_signal.json) holds the numbers the window
tests feed their mocked backend:

* smoothing: scipy.signal.savgol_filter on the subset (half-window 2 = window 5);
* the first derivative: numpy.gradient on the subset's own X (an evenly spaced subset);
* the FFT magnitude: numpy.fft.rfft of exactly those rows (the backend zero-pads to the next
  power of two and scales |FFT| / N, doubling the one-sided interior bins);
* a linear resample onto n points: numpy.interp over the subset's own X extent.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.signal import savgol_filter

from quantized.app import app

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "range_signal.json"

X = np.arange(40, dtype=float) * 0.5
Y = np.sin(X) + 0.1 * np.cos(7 * X)
EXCLUDED = [17]
ROWS = [i for i in range(10, 30) if i not in EXCLUDED]  # rows 11..30 (1-based), row 18 excluded
FFT_ROWS = list(range(8, 32))  # an X range 4.0..15.5
# No excluded row: the backend's difference at a GAP row is its own (not numpy.gradient's),
# so the derivative is pinned on an evenly spaced subset.
DERIV_ROWS = list(range(10, 30))


def _ds(rows: list[int]) -> dict[str, Any]:
    return {
        "time": X[rows].tolist(),
        "values": Y[rows].reshape(-1, 1).tolist(),
        "labels": ["V"],
        "units": ["mV"],
        "metadata": {},
    }


def _correct(rows: list[int], **params: Any) -> np.ndarray:
    body = {"dataset": _ds(rows), "params": {"signalChannels": [0], **params}}
    return np.asarray(
        client.post("/api/corrections/apply", json=body).json()["values"], dtype=float
    )[:, 0]


def test_fixture_is_the_scipy_numbers_on_the_subset() -> None:
    fx = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert fx["x"] == pytest.approx(X.tolist(), abs=1e-12)
    assert fx["y"] == pytest.approx(Y.tolist(), abs=1e-9)
    assert fx["subsetRows"] == ROWS
    assert fx["fftRows"] == FFT_ROWS
    assert fx["smoothed"] == pytest.approx(savgol_filter(Y[ROWS], 5, 2).tolist(), abs=1e-9)
    assert fx["derivRows"] == DERIV_ROWS
    assert fx["derivative"] == pytest.approx(
        np.gradient(Y[DERIV_ROWS], X[DERIV_ROWS]).tolist(), abs=1e-9
    )
    mag = np.abs(np.fft.rfft(Y[FFT_ROWS], n=32)) / len(FFT_ROWS)
    mag[1:-1] *= 2
    assert fx["fftMagnitude"] == pytest.approx(mag.tolist(), abs=1e-9)


def test_smoothing_a_subset_is_savgol_on_the_same_rows() -> None:
    got = _correct(
        ROWS, smoothEnabled=True, smoothMethod="savitzky-golay", smoothWindow=2, smoothPolyOrder=2
    )
    np.testing.assert_allclose(got, savgol_filter(Y[ROWS], 5, 2), atol=1e-9)
    whole = _correct(
        list(range(40)),
        smoothEnabled=True,
        smoothMethod="savitzky-golay",
        smoothWindow=2,
        smoothPolyOrder=2,
    )
    assert not np.allclose(
        whole[10:15], got[:5]
    )  # edges differ: the subset is smoothed as its own data


def test_first_derivative_of_a_subset_is_gradient_on_the_same_rows() -> None:
    got = _correct(DERIV_ROWS, derivativeMode="dY/dX")
    np.testing.assert_allclose(got, np.gradient(Y[DERIV_ROWS], X[DERIV_ROWS]), atol=1e-9)


def test_fft_of_a_subset_is_numpy_fft_on_exactly_those_rows() -> None:
    body = {
        "dataset": _ds(FFT_ROWS),
        "operation": "fft",
        "channels": [0],
        "output_type": "magnitude",
        "sided": "one",
        "window": "none",
        "detrend": "none",
        "zero_pad": 0,
        "segment_len": 0,
        "overlap": 0.5,
        "resample": False,
        "filter_type": "lowpass",
        "cutoff": [1],
        "order": 4,
        "correlation_demean": True,
    }
    out = client.post("/api/spectral/workbench", json=body).json()
    expected = np.abs(np.fft.rfft(Y[FFT_ROWS], n=32)) / len(FFT_ROWS)
    expected[1:-1] *= 2
    np.testing.assert_allclose(np.asarray(out["values"], dtype=float)[:, 0], expected, atol=1e-9)
    dx = X[1] - X[0]
    np.testing.assert_allclose(out["time"], np.fft.rfftfreq(32, d=dx), atol=1e-12)


def test_linear_resample_of_a_subset_is_interp_inside_its_extent() -> None:
    body = {
        "dataset": _ds(ROWS),
        "mode": "n_points",
        "n_points": 9,
        "method": "linear",
        "out_of_range": "nan",
        "unsorted": "refuse",
    }
    out = client.post("/api/transform/resample", json=body).json()["dataset"]
    grid = np.linspace(X[ROWS[0]], X[ROWS[-1]], 9)
    np.testing.assert_allclose(out["time"], grid, atol=1e-12)
    np.testing.assert_allclose(
        np.asarray(out["values"], dtype=float)[:, 0], np.interp(grid, X[ROWS], Y[ROWS]), atol=1e-9
    )
