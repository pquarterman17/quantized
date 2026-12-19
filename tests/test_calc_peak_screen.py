"""``screen_broad``: candidates far wider than the pattern's own peaks are background."""

from __future__ import annotations

from quantized.calc.peak_screen import BROAD_WIDTH_FACTOR, MIN_REFERENCE_PEAKS, screen_broad


def _p(c, fw, h=50.0):
    return {"center": c, "fwhm": fw, "height": h}


def test_the_hump_is_rejected_with_its_width_and_the_typical_width():
    peaks = [_p(8.4, 0.96)] + [_p(20 + 5 * i, 0.19 + 0.01 * i) for i in range(8)]
    kept, rej = screen_broad(peaks)
    assert len(kept) == 8 and [r["center"] for r in rej] == [8.4]
    assert rej[0]["kind"] == "broad"
    assert rej[0]["reason"].startswith("treated as background: width 0.96 deg")
    assert "typical" in rej[0]["reason"]


def test_width_growth_with_angle_is_not_broad():
    # 0.14 -> 0.34 across the pattern (K-alpha splitting + tan(theta) broadening): all real.
    peaks = [_p(20 + 8 * i, 0.14 + 0.03 * i) for i in range(8)]
    kept, rej = screen_broad(peaks)
    assert len(kept) == 8 and rej == []


def test_several_broad_candidates_cannot_shelter_each_other():
    peaks = [_p(8, 1.0), _p(9, 1.1), _p(10, 0.9)] + [_p(20 + 5 * i, 0.2) for i in range(6)]
    kept, rej = screen_broad(peaks)
    assert len(kept) == 6 and len(rej) == 3


def test_too_few_candidates_cannot_define_typical_so_nothing_is_removed():
    peaks = [_p(8, 5.0)] + [_p(20 + 5 * i, 0.2) for i in range(MIN_REFERENCE_PEAKS - 2)]
    assert screen_broad(peaks) == (peaks, [])


def test_the_threshold_is_the_named_constant():
    base = [_p(20 + 5 * i, 0.2) for i in range(6)]
    just_under = _p(5, 0.2 * BROAD_WIDTH_FACTOR * 0.98)
    just_over = _p(6, 0.2 * BROAD_WIDTH_FACTOR * 1.1)
    kept, rej = screen_broad([just_under, just_over, *base])
    assert just_under in kept and [r["center"] for r in rej] == [6]


def test_a_spike_on_a_raised_residual_is_a_pedestal_not_a_peak():
    import numpy as np

    from quantized.calc.peak_screen import screen_pedestal

    x = np.arange(5.0, 40.0, 0.013)
    rng = np.random.default_rng(0)
    r = 20.0 * np.exp(-4 * np.log(2) * ((x - 8.0) / 8.0) ** 2) + rng.normal(0, 1.0, x.size)
    r += 60.0 * np.exp(-4 * np.log(2) * ((x - 30.0) / 0.15) ** 2)  # a real peak
    sig = np.full_like(x, 1.0)
    spike = {"center": 8.0, "fwhm": 0.08, "height": 22.0}
    real = {"center": 30.0, "fwhm": 0.15, "height": 60.0}
    kept, rej = screen_pedestal(x, r, sig, [spike, real], 5)
    assert kept == [real]
    assert rej[0]["kind"] == "pedestal" and "broad feature" in rej[0]["reason"]


def test_a_real_peak_beside_a_strong_one_is_not_a_pedestal():
    import numpy as np

    from quantized.calc.peak_screen import screen_pedestal

    x = np.arange(20.0, 40.0, 0.013)
    u = lambda c, f: 1 / (1 + 4 * ((x - c) / f) ** 2)  # noqa: E731
    noise = np.random.default_rng(1).normal(0, 1.0, x.size)
    r = 500.0 * u(30.0, 0.15) + 30.0 * u(30.6, 0.15) + noise
    weak = {"center": 30.6, "fwhm": 0.15, "height": 30.0}
    strong = {"center": 30.0, "fwhm": 0.15, "height": 500.0}
    kept, rej = screen_pedestal(x, r, np.full_like(x, 1.0), [strong, weak], 5)
    assert weak in kept and rej == []
