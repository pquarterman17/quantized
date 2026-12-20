"""Hc, shift, jitter, spacing, background bias and loop splitting of a measured loop."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetometry import hysteresis_analysis
from quantized.calc.magnetometry_branches import split_runs
from quantized.calc.magnetometry_loops import detect_loops


def loop(
    hc=200.0, ms=1e-3, w=100.0, hmax=5000.0, step=50.0, h0=0.0, m0=0.0, chi=0.0, noise=0.0,
    seed=0, grid=None,
):
    hd = grid if grid is not None else np.arange(hmax, -hmax - 1e-9, -step)
    hu = hd[::-1]
    h = np.concatenate([hd, hu[1:]])
    m = np.concatenate([ms * np.tanh((hd - h0 + hc) / w), ms * np.tanh((hu - h0 - hc) / w)[1:]])
    m = m + m0 + chi * h
    if noise:
        m = m + noise * ms * np.random.default_rng(seed).standard_normal(m.size)
    return h, m


@pytest.mark.parametrize("shift", [0.0, 100.0, 250.0, 400.0, -400.0, 800.0])
def test_hc_is_half_the_distance_and_the_shift_is_the_midpoint(shift: float) -> None:
    h, m = loop(h0=shift)
    r = hysteresis_analysis(h, m)
    assert r["HcMean"] == pytest.approx(200.0, abs=1.0)  # was +25 % at 250, +100 % at 400
    assert r["HShift"] == pytest.approx(shift, abs=1.0)


def test_one_crossing_only_says_hc_cannot_be_told_from_a_shift() -> None:
    h, m = loop(h0=1400.0, hmax=1300.0, step=10.0)
    r = hysteresis_analysis(h, m)
    assert np.isnan(r["HcMean"]) and np.isnan(r["HShift"])
    assert np.isfinite(r["Hc"]).sum() == 1
    assert any("cannot be told from a loop shift" in w for w in r["warnings"])


def test_remanence_is_half_the_distance_with_a_vertical_offset_larger_than_it() -> None:
    h, m = loop(m0=1.2e-3)
    r = hysteresis_analysis(h, m)
    clean = hysteresis_analysis(*loop())
    assert r["MrMean"] == pytest.approx(clean["MrMean"], rel=0.01)  # the mean of |Mr| said 1.2e-3
    assert r["MShift"] == pytest.approx(1.2e-3, rel=0.01)


def test_symmetric_loop_values_unchanged() -> None:
    r = hysteresis_analysis(*loop())
    assert r["HcMean"] == pytest.approx(np.nanmean(np.abs(r["Hc"])))
    assert r["MrMean"] == pytest.approx(np.nanmean(np.abs(r["Mr"])))
    assert r["MsMean"] == pytest.approx(np.nanmean(np.abs(r["Ms"])))


GRID = np.concatenate([np.arange(5000, 300, -100.0), np.arange(300, -300, -5.0), np.arange(-300, -5001, -100.0)])  # noqa: E501


@pytest.mark.parametrize("jitter", [2.0, 3.0, 5.0])
def test_field_readback_jitter_does_not_cut_the_branch(jitter: float) -> None:
    for seed in range(5):
        h, m = loop(hc=20.0, w=15.0, grid=GRID, noise=0.005, seed=seed)
        h = h + jitter * np.random.default_rng(100 + seed).standard_normal(h.size)
        r = hysteresis_analysis(h, m)
        assert np.isfinite(r["Hc"]).all(), r["warnings"]
        assert r["HcMean"] == pytest.approx(20.0, abs=3.0)
        assert not any("No M=0 crossing" in w for w in r["warnings"])


@pytest.mark.parametrize("jitter", [1.0, 2.0, 4.0])
def test_jitter_larger_than_the_field_step_keeps_both_branches(jitter: float) -> None:
    """A 1 Oe step read back with 1 to 4 Oe of jitter: no single run is longer than the jitter."""
    h, m = loop(hc=20.0, w=30.0, hmax=1000.0, step=1.0)
    for seed in range(5):
        r = hysteresis_analysis(h + np.random.default_rng(seed).normal(0, jitter, h.size), m)
        assert r["HcMean"] == pytest.approx(20.0, abs=8.0), r["warnings"]


def test_jitter_as_large_as_a_coarse_step_is_said() -> None:
    h, m = loop(hc=20.0, w=30.0, hmax=1000.0, step=20.0)
    for seed in range(5):
        r = hysteresis_analysis(h + np.random.default_rng(seed).normal(0, 20.0, h.size), m)
        assert any("only known to" in w for w in r["warnings"]), r["warnings"]


def test_real_reversals_still_split() -> None:
    h = np.concatenate([np.arange(-5000, 3000, 50.0), np.arange(3000, 1000, -50.0),
                        np.arange(1000, 5000, 50.0), np.arange(5000, -5001, -50.0)])
    runs = split_runs(h)
    assert len(runs) == 4


def test_coarse_field_step_is_said_with_unit_and_carried_as_uncertainty() -> None:
    h, m = loop(hc=20.0, w=30.0, step=100.0)
    r = hysteresis_analysis(h, m, field_unit="Oe")
    assert any("about 100 Oe apart" in w for w in r["warnings"])
    assert r["HcUncertainty"] == pytest.approx(50.0)


def test_fine_field_step_has_no_resolution_note() -> None:
    r = hysteresis_analysis(*loop(step=5.0, w=100.0))
    assert not any("only known to" in w for w in r["warnings"])


SLOPES = [(4e-8, "too high"), (1e-8, "too high"), (-1e-8, "too low")]


@pytest.mark.parametrize(("chi", "way"), SLOPES)
def test_slope_times_field_is_called_out_against_ms(chi: float, way: str) -> None:
    for seed in range(5):
        h, m = loop(chi=chi, noise=0.003, seed=seed)
        r = hysteresis_analysis(h, m)
        assert any(way in w for w in r["warnings"]), r["warnings"]
        assert np.isfinite(r["backgroundSlope"])


@pytest.mark.parametrize("chi", [0.0, 2e-9])
def test_no_slope_warning_for_a_flat_or_noise_level_tail(chi: float) -> None:
    for seed in range(10):
        r = hysteresis_analysis(*loop(chi=chi, noise=0.003, seed=seed))
        assert not any("too high" in w or "too low" in w for w in r["warnings"])


def two_sweep_loop(n: int = 400):
    h = np.concatenate([np.linspace(5000, -5000, n // 2), np.linspace(-5000, 5000, n // 2)])
    return h


def test_housekeeping_column_stepping_near_the_end_never_splits_a_loop() -> None:
    h = two_sweep_loop()
    aux = np.where(np.arange(h.size) < 376, 37.0, 38.5)
    for name in ("Motor Heatsink Temp. (C)", "Sensor Aux (C)"):  # by name, and by the data rule
        det = detect_loops(h, {name: aux})
        assert [(s.start, s.stop) for s in det.spans] == [(0, h.size)], name


def test_two_real_levels_still_split_and_housekeeping_name_is_not_a_level() -> None:
    h = np.concatenate([two_sweep_loop(), two_sweep_loop()])
    temp = np.repeat([2.0, 4.0], h.size // 2)
    det = detect_loops(h, {"Temperature (K)": temp, "Motor Heatsink Temp. (C)": temp * 3})
    assert len(det.spans) == 2
    assert list(det.spans[0].held) == ["Temperature (K)"]


def test_a_piece_too_short_to_be_a_loop_is_never_a_loop() -> None:
    h = np.concatenate([two_sweep_loop(), np.linspace(5000, 2000, 30)])
    temp = np.where(np.arange(h.size) < 400, 2.0, 4.0)
    det = detect_loops(h, {"Temperature (K)": temp})
    assert len(det.spans) == 1
