"""Peak tracking across a dataset series: golden parity vs MATLAB fitting.trackPeak."""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import numpy as np
import pytest
from numpy.testing import assert_allclose

from quantized.calc.peak_track import track_peak
from quantized.datastruct import DataStruct


@pytest.mark.golden
@pytest.mark.parametrize("shape", ["gaussian", "lorentzian"])
def test_track_peak_matches_matlab(
    shape: str, load_golden: Callable[[str], dict[str, Any]]
) -> None:
    g = load_golden("calc_trackpeak.json")
    x = np.asarray(g["x"], dtype=float)
    blk = g[shape]
    datasets = [(x, np.asarray(yi, dtype=float)) for yi in blk["y"]]
    r = track_peak(datasets, g["seed"], window=g["window"], shape=shape)
    ref = blk["result"]
    assert r["found"] == [bool(v) for v in ref["found"]]
    for key in ("center", "height", "fwhm", "area", "R2"):
        assert_allclose(
            np.asarray(r[key], dtype=float),
            np.asarray(ref[key], dtype=float).ravel(),
            rtol=1e-6, atol=1e-8, err_msg=f"{shape}.{key}",
        )


def _drifting_series(centers: list[float]) -> list[tuple[np.ndarray, np.ndarray]]:
    x = np.linspace(40.0, 50.0, 200)
    return [(x, 100.0 * np.exp(-((x - c) ** 2) / (2 * 0.5**2)) + 2.0) for c in centers]


def test_track_follows_drifting_peak() -> None:
    centers = [45.0, 45.4, 45.9, 46.5]
    r = track_peak(_drifting_series(centers), 45.0, window=2.0, shape="gaussian")
    assert all(r["found"])
    assert_allclose(r["center"], centers, atol=1e-2)


@pytest.mark.parametrize("level", [0.0, -3.0, 7.0])
def test_a_flat_window_is_not_a_peak_without_a_baseline(level: float) -> None:
    x = np.linspace(-5.0, 5.0, 121)
    peak = 3.0 * np.exp(-((x - 0.4) ** 2) / (2 * 0.8**2))
    scans = [(x, peak), (x, np.full_like(x, level)), (x, peak)]
    r = track_peak(scans, 0.3, window=2.0)
    assert r["found"] == [True, False, True]
    assert ("minimum height" if level < 0 else "flat") in r["reason"][1]
    # Follow kept the last real position, not the window edge.
    assert_allclose(r["center"][2], 0.4, atol=1e-3)


def test_no_follow_loses_peak_that_drifts_out_of_window() -> None:
    # Peak migrates far; without follow the fixed window around the seed loses it.
    centers = [45.0, 46.0, 47.5, 49.0]
    r = track_peak(_drifting_series(centers), 45.0, window=1.0, shape="gaussian", follow=False)
    assert r["found"][0] is True
    assert r["found"][-1] is False  # 49.0 is outside [44, 46]


def test_min_height_filters_small_peaks() -> None:
    x = np.linspace(40.0, 50.0, 200)
    small = (x, 5.0 * np.exp(-((x - 45.0) ** 2) / (2 * 0.5**2)) + 1.0)
    r = track_peak([small], 45.0, window=2.0, shape="gaussian", min_height=50.0)
    assert r["found"] == [False]


def test_track_peak_accepts_datastruct() -> None:
    x = np.linspace(40.0, 50.0, 200)
    y = 100.0 / (1.0 + ((x - 45.5) / 0.5) ** 2) + 2.0
    ds = DataStruct.create(x, y, labels=["I"], units=["a.u."], metadata={})
    r = track_peak([ds], 45.0, window=2.0, shape="lorentzian")
    assert r["found"] == [True]
    assert r["center"][0] == pytest.approx(45.5, abs=1e-2)


def test_invalid_shape_raises() -> None:
    x = np.linspace(40.0, 50.0, 50)
    with pytest.raises(ValueError, match="gaussian"):
        track_peak([(x, x)], 45.0, shape="voigt")


def test_empty_series_returns_zero_datasets() -> None:
    r = track_peak([], 45.0)
    assert r["nDatasets"] == 0
    assert r["center"] == []


def test_linear_baseline_measures_the_peak_above_a_sloping_background() -> None:
    x = np.linspace(40.0, 50.0, 400)
    y = 50.0 * np.exp(-((x - 45.3) ** 2) / (2 * 0.2**2)) + 30.0 * x
    r = track_peak([(x, y)], 45.0, window=1.0, baseline="linear")
    assert r["found"] == [True]
    assert_allclose(r["center"][0], 45.3, atol=1e-2)
    assert_allclose(r["height"][0], 50.0, rtol=2e-2)
    assert r["centerErr"][0] >= 0 and r["reason"] == [""]


def test_a_missed_scan_says_why() -> None:
    x = np.linspace(40.0, 50.0, 200)
    r = track_peak([(x, np.zeros_like(x))], 45.0, window=1.0, min_height=1.0)
    assert r["found"] == [False]
    assert "minimum height" in r["reason"][0]
    with pytest.raises(ValueError, match="baseline"):
        track_peak([(x, x)], 45.0, baseline="cubic")


def test_the_default_settings_follow_a_drifting_peak_without_bias() -> None:
    # No background, sigma 3, automatic window (5): an end-line baseline here
    # would read the height 26 % low and shift the centre.
    x = np.linspace(0.0, 100.0, 1001)
    centers = [50.0, 51.0, 52.5, 54.0]
    r = track_peak([(x, 10.0 * np.exp(-((x - c) ** 2) / (2 * 3.0**2))) for c in centers], 50.0)
    assert_allclose(r["center"], centers, atol=1e-3)
    assert_allclose(r["height"], [10.0] * 4, rtol=1e-3)
    assert_allclose(r["fwhm"], [7.065] * 4, rtol=1e-3)
