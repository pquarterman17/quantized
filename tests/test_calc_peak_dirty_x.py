"""Peak search and SNIP background on traces with repeated x or gap rows."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.baseline import estimate_background
from quantized.calc.peaks import find_peaks_robust


def _trace(x: np.ndarray) -> np.ndarray:
    peak = 100.0 * np.exp(-4.0 * np.log(2.0) * ((x - 5.0) / 0.5) ** 2)
    return np.asarray(peak + np.random.default_rng(0).normal(5.0, 0.5, x.size))


def test_stacked_scans_on_one_grid_keep_their_peak_above_the_background() -> None:
    # median x step 0: SNIP returned the data as its own background (subtracting
    # it erased the signal) and the finder listed nothing
    x = np.repeat(np.linspace(0.0, 10.0, 501), 3)
    y = _trace(x)
    assert np.ptp(y - estimate_background(x, y)) > 90.0
    peaks, _ = find_peaks_robust(x, y)
    assert [p["center"] for p in peaks] == [pytest.approx(5.0, abs=0.03)]
    assert peaks[0]["fwhm"] == pytest.approx(0.5, abs=0.03)


def test_one_gap_row_does_not_blank_the_search() -> None:
    x = np.linspace(0.0, 10.0, 501)
    y = _trace(x)
    y[100] = np.nan
    peaks, background = find_peaks_robust(x, y)
    assert [p["center"] for p in peaks] == [pytest.approx(5.0, abs=0.03)]
    assert background.shape == y.shape
    assert np.flatnonzero(np.isnan(background)).tolist() == [100]
