"""Initial curve toward negative field, and background tails with no field spread.

The expected values are the parameters the synthetic loops are built from.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.magnetometry import hysteresis_analysis, subtract_hysteresis_background
from quantized.calc.magnetometry_background import subtract_hysteresis_background_rows

MS, HC, WIDTH, CHI = 1e-3, 200.0, 100.0, 1e-7


def _sweep(start: float, stop: float, shift: float) -> tuple[np.ndarray, np.ndarray]:
    h = np.linspace(start, stop, int(abs(stop - start) / 25) + 1)
    return h, MS * np.tanh((h - shift) / WIDTH)


def _virgin_then_up(sign: int) -> tuple[np.ndarray, np.ndarray]:
    """Demagnetised at 0 -> sign*5000 -> -sign*5000."""
    h0 = np.linspace(0.0, sign * 5000.0, 201)
    h1, m1 = _sweep(sign * 5000.0, -sign * 5000.0, -sign * HC)
    return np.r_[h0, h1[1:]], np.r_[MS * np.tanh(h0 / WIDTH), m1[1:]]


@pytest.mark.parametrize("sign", [1, -1])
def test_initial_curve_is_not_read_as_a_loop_branch(sign: int) -> None:
    r = hysteresis_analysis(*_virgin_then_up(sign))
    # One branch only, so no Hc; reading the initial curve as the other gave HC/2.
    assert math.isnan(r["HcMean"])
    assert np.nanmax(np.abs(r["Hc"])) == pytest.approx(HC, rel=1e-6)
    assert r["virgin"]["H"].size == 200  # the turning point opens the next run


def test_negative_virgin_curve_before_a_full_loop_keeps_the_loop_values() -> None:
    h, m = _virgin_then_up(-1)
    h2, m2 = _sweep(5000.0, -5000.0, -HC)
    r = hysteresis_analysis(np.r_[h, h2[1:]], np.r_[m, m2[1:]])
    assert r["HcMean"] == pytest.approx(HC, rel=1e-6)
    assert r["HShift"] == pytest.approx(0.0, abs=1e-6)


def test_descending_sweep_from_remanence_is_still_a_branch() -> None:
    h1, m1 = _sweep(0.0, -5000.0, -HC)  # starts near +Ms: not demagnetised
    h2, m2 = _sweep(-5000.0, 5000.0, HC)
    r = hysteresis_analysis(np.r_[h1, h2[1:]], np.r_[m1, m2[1:]])
    assert r["HcMean"] == pytest.approx(HC, rel=1e-6)


def _loop(neg_end: float) -> tuple[np.ndarray, np.ndarray]:
    d, md = _sweep(5000.0, neg_end, -HC)
    a, ma = _sweep(neg_end, 5000.0, HC)
    h = np.r_[d, a]
    return h, np.r_[md, ma] + CHI * h


def test_tail_holding_only_the_doubled_turning_point_gives_no_slope_of_its_own() -> None:
    h, m = _loop(-3600.0)
    h, m = np.r_[h[h > -3500.0], -3600.0, -3600.0], np.r_[m[h > -3500.0], *([-MS - 3600 * CHI] * 2)]
    _, slope, offset = subtract_hysteresis_background(h, m)
    assert slope == pytest.approx(CHI, rel=1e-6)
    assert offset == pytest.approx(0.0, abs=1e-9)


def test_one_stray_point_past_the_other_side_does_not_fold_the_jump_into_the_slope() -> None:
    h, m = _loop(-3000.0)
    h, m = np.r_[h, -3600.0], np.r_[m, -MS - 3600 * CHI]
    _, slope, offset = subtract_hysteresis_background(h, m)
    assert slope == pytest.approx(CHI, rel=1e-6)  # was 3x chi
    assert offset == 0.0


def test_soft_loop_starting_at_a_small_remanence_keeps_that_branch() -> None:
    # Mr is 2 % of Ms, inside the moment tolerance: only the comparison with the
    # ascending branch's remanence tells this sweep from an initial curve.
    hc = 2.0
    h1, m1 = _sweep(0.0, -5000.0, -hc)
    h2, m2 = _sweep(-5000.0, 5000.0, hc)
    r = hysteresis_analysis(np.r_[h1, h2[1:]], np.r_[m1, m2[1:]])
    assert math.isfinite(r["HcMean"])
    assert r["virgin"]["H"].size == 0


def test_a_gap_row_in_one_tail_does_not_stop_the_centring() -> None:
    h, m = _loop(-5000.0)
    m = m + 5e-4
    m[3] = np.nan
    _, slope, offset = subtract_hysteresis_background(h, m)
    assert slope == pytest.approx(CHI, rel=1e-6)
    assert offset == pytest.approx(5e-4, rel=1e-6)


def _noisy_start(
    first: str, hc: float, noise: float, jitter: float, step: float, seed: int
) -> tuple[np.ndarray, np.ndarray]:
    """0 -> -H -> +H with seeded moment noise (share of Ms) and field readback jitter (Oe)."""
    rng = np.random.default_rng(seed)
    end = 1000.0 if step < 10 else 5000.0
    n = int(end / step)
    h = np.r_[np.linspace(0.0, -end, n + 1), np.linspace(-end, end, 2 * n + 1)[1:]]
    true = h + jitter * rng.standard_normal(h.size)  # the moment follows the real field
    m = MS * np.tanh((true - hc) / WIDTH)
    lead = true[: n + 1]
    if first == "remanence":
        m[: n + 1] = MS * np.tanh((lead + hc) / WIDTH)
    elif first == "initial":  # inside the loop, halfway between the branches
        m[: n + 1] = 0.5 * MS * (np.tanh((lead + hc) / WIDTH) + np.tanh((lead - hc) / WIDTH))
    elif first == "paramagnet":
        m = MS * np.tanh(true / WIDTH)
    else:  # diamagnet
        m = -CHI * true
    return h, m + noise * MS * rng.standard_normal(h.size)


@pytest.mark.parametrize(
    ("hc", "noise", "jitter", "step"),
    [(3.0, 0.02, 0.0, 2.0), (3.0, 0.01, 0.0, 2.0), (5.0, 0.02, 0.0, 2.0), (2.0, 0.0, 2.0, 25.0)],
)
def test_noise_does_not_turn_a_small_remanence_branch_into_an_initial_curve(
    hc: float, noise: float, jitter: float, step: float
) -> None:
    for seed in range(60):
        r = hysteresis_analysis(*_noisy_start("remanence", hc, noise, jitter, step, seed))
        assert r["virgin"]["H"].size == 0 or r["descending"]["H"].size > 0, seed
        assert not any("initial (virgin) curve" in w for w in r["warnings"]), seed


@pytest.mark.parametrize("sample", ["paramagnet", "diamagnet"])
@pytest.mark.parametrize(("noise", "jitter", "step"), [(0.01, 0.0, 2.0), (0.0, 2.0, 25.0)])
def test_a_sample_without_hysteresis_has_no_initial_curve_toward_negative_field(
    sample: str, noise: float, jitter: float, step: float
) -> None:
    for seed in range(60):
        r = hysteresis_analysis(*_noisy_start(sample, 0.0, noise, jitter, step, seed))
        assert not any("initial (virgin) curve" in w for w in r["warnings"]), seed


def test_a_noisy_initial_curve_toward_negative_field_is_still_found() -> None:
    for seed in range(20):
        r = hysteresis_analysis(*_noisy_start("initial", 200.0, 0.02, 2.0, 2.0, seed))
        assert math.isnan(r["HcMean"]), seed
        assert any("initial (virgin) curve" in w for w in r["warnings"]), seed


def test_tails_with_no_field_spread_still_centre_the_loop() -> None:
    # 2500 Oe steps: each tail holds only the doubled end reading, so no slope can be fitted.
    d = np.arange(5000.0, -5001.0, -2500.0)
    h = np.r_[d, d[::-1]]
    m = np.r_[MS * np.tanh((d + HC) / WIDTH), MS * np.tanh((d[::-1] - HC) / WIDTH)] + 4e-4
    corrected, slope, offset, warning = subtract_hysteresis_background_rows(h, m)
    assert slope == 0.0
    assert offset == pytest.approx(4e-4, rel=1e-9)
    assert corrected[0] == pytest.approx(MS, rel=1e-9)
    assert "only the vertical offset" in warning


def test_tails_with_no_spread_at_unequal_fields_are_left_alone() -> None:
    h = np.r_[5000.0, 5000.0, 0.0, -4000.0, -4000.0]
    m = MS * np.sign(h) + CHI * h + 4e-4
    _, slope, offset = subtract_hysteresis_background(h, m)
    assert (slope, offset) == (0.0, 0.0)
