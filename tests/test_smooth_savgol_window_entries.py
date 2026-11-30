"""One Savitzky-Golay "window longer than the data" refusal for every entry (bug hunt 27, F3)."""

from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.signal import savgol_filter

from quantized import api as qz
from quantized.app import app
from quantized.calc.processing import smooth_data
from quantized.calc.sims_correct import smooth_profiles
from quantized.datastruct import DataStruct

client = TestClient(app)
Y7 = np.arange(7, dtype=float) ** 2


def test_smooth_data_refuses_and_names_both_lengths() -> None:
    with pytest.raises(ValueError, match=r"\(101 points\).*\(7 points\)"):
        smooth_data(Y7, method="savitzky-golay", window=50)
    with pytest.raises(ValueError, match="longer than the data"):
        smooth_data(np.column_stack([Y7, Y7]), method="savitzky-golay", window=4)


def test_window_equal_to_data_runs_and_matches_scipy() -> None:
    got = smooth_data(Y7, method="savitzky-golay", window=3)
    np.testing.assert_allclose(got, savgol_filter(Y7, 7, 2), atol=1e-9)


@pytest.mark.parametrize("method", ["moving", "gaussian"])
def test_other_methods_still_clamp(method: str) -> None:
    assert smooth_data(Y7, method=method, window=50).shape == (7,)


def test_one_point_column_is_still_returned_unchanged() -> None:
    one = np.array([3.0])
    np.testing.assert_array_equal(smooth_data(one, method="savitzky-golay", window=5), [3.0])


def test_public_smooth_refuses() -> None:
    d = DataStruct.create(np.arange(7.0), Y7.reshape(-1, 1), labels=["y"], units=[""])
    with pytest.raises(ValueError, match="longer than the data"):
        qz.smooth(d, method="savitzky-golay", window=50)


def test_smooth_profiles_refuses_a_short_run() -> None:
    x = np.arange(7.0)
    with pytest.raises(ValueError, match="longer than the data"):
        smooth_profiles(x, Y7.reshape(-1, 1), method="savitzky-golay", window=50)


def test_sims_route_is_422() -> None:
    d = DataStruct.create(np.arange(7.0), Y7.reshape(-1, 1), labels=["y"], units=[""])
    resp = client.post(
        "/api/sims/process",
        json={"dataset": d.to_dict(), "smoothing": {"method": "savitzky-golay", "window": 50}},
    )
    assert resp.status_code == 422, resp.text
    assert "longer than the data" in resp.json()["detail"]


def test_hysteresis_pre_smooth_route_is_422() -> None:
    h = np.concatenate([np.linspace(-1, 1, 15), np.linspace(1, -1, 15)])
    resp = client.post(
        "/api/magnetometry/hysteresis", json={"h": h.tolist(), "m": h.tolist(), "pre_smooth": 40}
    )
    assert resp.status_code == 422, resp.text
    assert "longer than the data" in resp.json()["detail"]
