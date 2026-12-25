"""The complex Morlet frequency axis against a tone of known frequency."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.wavelets import cwt_scalogram


@pytest.mark.parametrize("centre", [0.1, 0.3, 0.47, 0.8, 1.0])
def test_morlet_frequency_of_a_scale_uses_the_chosen_centre(centre: float) -> None:
    pytest.importorskip("pywt")
    dt = 0.001
    scales = np.array([centre / (50.0 * dt)])
    _, freqs, fc = cwt_scalogram(np.zeros(256), dt, f"cmor1.5-{centre}", scales)
    assert fc == pytest.approx(centre)
    assert freqs[0] == pytest.approx(50.0)
