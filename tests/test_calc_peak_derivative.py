"""Derivative peak finder (calc.peak_derivative) on dense, noisy traces."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.peak_derivative import find_peaks_derivative


@pytest.mark.parametrize("n", [1503, 3000, 8000])
def test_a_clear_peak_is_not_lost_on_a_densely_sampled_noisy_trace(n: int) -> None:
    # the derivative's zero sits a sample off the smoothed maximum, where the
    # prominence read 0: a SNR-200 peak went missing in up to 29 of 40 draws
    x = np.linspace(0.0, 10.0, n)
    clean = 100.0 * np.exp(-4.0 * np.log(2.0) * ((x - 5.0) / 0.5) ** 2) + 5.0
    for seed in range(10):
        y = clean + np.random.default_rng(seed).normal(0.0, 0.5, n)
        peaks, _ = find_peaks_derivative(x, y)
        assert [round(p["center"], 1) for p in peaks] == [5.0], seed
