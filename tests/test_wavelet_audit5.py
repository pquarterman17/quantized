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


def test_a_pure_tone_peaks_at_its_own_frequency() -> None:
    """|W| of a tone f0 is sqrt(s) exp(-pi^2 B (s f0 dt - C)^2), so it peaks at
    s f0 dt = (C + sqrt(C^2 + 1 / (pi^2 B))) / 2: the frequency C / (s dt) follows in closed form."""
    pytest.importorskip("pywt")
    dt, tone, width, centre = 0.001, 50.0, 30.0, 0.3
    t = np.arange(4096) * dt
    scales = np.geomspace(0.8, 1.25, 301) * centre / (tone * dt)
    mag, freqs, _ = cwt_scalogram(np.cos(2 * np.pi * tone * t), dt, f"cmor{width}-{centre}", scales)
    peak = freqs[int(np.argmax(mag[:, 1900:2200].mean(axis=1)))]
    product = 0.5 * (centre + np.sqrt(centre**2 + 1.0 / (np.pi**2 * width)))
    assert peak == pytest.approx(tone * centre / product, rel=0.005)  # 49.5; it read 51.5
