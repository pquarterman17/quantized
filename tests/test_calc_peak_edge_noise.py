"""A noisier scan END is judged against its own noise (S18, isopropanol_asdf.jdx).

One global sigma rated every noise maximum at a detector's noisy end SNR 44 to 300 and listed
it as a peak. ``peak_edge_noise`` measures the end on its own, and only an end: a noisy middle,
a scan with even noise, a coarsely sampled spectrum, the Poisson models and the XRD searches are
exactly as before.
"""

from __future__ import annotations

import numpy as np

from quantized.calc.peak_edge_noise import MIN_SAMPLES, edge_noise_scale
from quantized.calc.peaks import find_peaks_robust

N = 8000
X = np.linspace(400.0, 4000.0, N)
BANDS = [(900.0, 0.6, 30.0), (1700.0, 1.0, 20.0), (2900.0, 0.5, 60.0)]


def _bands() -> np.ndarray:
    y = np.zeros(N)
    for c, h, w in BANDS:
        y += h * np.exp(-0.5 * ((X - c) / (w / 2.355)) ** 2)
    return y


def _noise(seed: int, sigma: np.ndarray) -> np.ndarray:
    """Correlated (3 samples), heavy-tailed noise: what a detector gives at its edge."""
    z = np.random.default_rng(seed).standard_t(3, N + 2)
    return np.asarray(((z[:-2] + z[1:-1] + z[2:]) / np.sqrt(3.0)) * sigma)


def _sigma(kind: str) -> np.ndarray:
    s0 = 0.002
    if kind == "even":
        return np.full(N, s0)
    if kind == "end":
        return np.asarray(s0 * (1 + 14 * np.clip((X - 3400) / 600, 0, 1) ** 1.5))
    if kind == "start":
        return np.asarray(s0 * (1 + 14 * np.clip((1000 - X) / 600, 0, 1) ** 1.5))
    if kind == "middle":
        return np.asarray(s0 * (1 + 14 * np.exp(-0.5 * ((X - 2200) / 150) ** 2)))
    raise ValueError(kind)


def _find(y: np.ndarray, **kw: object) -> list[dict[str, float]]:
    peaks, _ = find_peaks_robust(X, y, max_width_deg=0.0, waive_count_snr=10.0, **kw)  # type: ignore[arg-type]
    return peaks


def _same(a: list[dict[str, float]], b: list[dict[str, float]]) -> bool:
    """The same peaks (NaN fields, e.g. area, compare unequal as numbers)."""
    key = ("center", "fwhm", "height", "prominence", "localSNR")
    return [tuple(p[k] for k in key) for p in a] == [tuple(p[k] for k in key) for p in b]


def _false(peaks: list[dict[str, float]]) -> list[float]:
    return [p["center"] for p in peaks if all(abs(p["center"] - c) > 15 for c, _, _ in BANDS)]


def test_noise_maxima_at_a_noisy_end_are_no_longer_peaks():
    before = after = 0
    for seed in range(8):
        y = _bands() + _noise(seed, _sigma("end"))
        before += len(_false(_find(y, edge_noise=False)))
        after += len(_false(_find(y, edge_noise=True)))
    assert before >= 20  # the fault: several noise maxima per scan listed as peaks
    assert after <= 2


def test_the_real_bands_are_kept_with_the_end_noisy_and_at_the_start_too():
    for kind in ("end", "start"):
        y = _bands() + _noise(3, _sigma(kind))
        centres = [p["center"] for p in _find(y)]
        for c, _, _ in BANDS:
            assert any(abs(c - p) < 15 for p in centres), (kind, c)


def test_a_strong_band_inside_the_noisy_end_survives():
    y = _bands() + 1.0 * np.exp(-0.5 * ((X - 3800) / (25 / 2.355)) ** 2) + _noise(1, _sigma("end"))
    assert any(abs(p["center"] - 3800) < 15 for p in _find(y))


def test_even_noise_and_a_noisy_middle_are_untouched():
    for kind in ("even", "middle"):
        y = _bands() + _noise(5, _sigma(kind))
        assert edge_noise_scale(y) is None
        assert _same(_find(y, edge_noise=True), _find(y, edge_noise=False))


def test_a_coarsely_sampled_scan_is_untouched():
    n = MIN_SAMPLES - 1
    y = np.random.default_rng(0).normal(0, 1, n)
    y[:100] *= 30.0  # a "noisy end" the rule would otherwise flag
    assert edge_noise_scale(y) is None


def test_a_scan_noisy_over_much_of_its_length_has_no_edge():
    y = np.random.default_rng(2).normal(0, 1, N)
    y[: N // 2] *= 10.0
    assert edge_noise_scale(y) is None


def test_the_scale_is_one_outside_the_noisy_run_and_never_below_one():
    y = _bands() + _noise(4, _sigma("end"))
    scale = edge_noise_scale(y)
    assert scale is not None
    assert float(scale.min()) >= 1.0
    assert float(scale[: N // 2].max()) == 1.0
    assert float(scale[-1]) > 3.0


def test_the_poisson_model_and_strict_prominence_ignore_the_rule():
    y = _bands() + _noise(6, _sigma("end"))
    for opt in ({"noise_model": "poisson"}, {"strict_prominence": True}):
        assert _same(_find(y, edge_noise=True, **opt), _find(y, edge_noise=False, **opt))
