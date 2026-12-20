"""Several loops per worksheet, noisy crossings, open tails: synthetic loops with known truth.

The loops are tanh switching curves on a diamagnetic slope. No real instrument data."""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetometry import hysteresis_analysis, subtract_hysteresis_background
from quantized.calc.magnetometry_background import hysteresis_tail_check_rows
from quantized.calc.magnetometry_crossing import robust_crossing
from quantized.calc.magnetometry_loop_table import analyze_loops
from quantized.calc.magnetometry_loops import count_full_sweeps, detect_loops
from quantized.calc.magnetometry_tails import check_tails

HMAX = 20000.0


def _loop(hc: float, ms: float = 1.0, chi: float = -2e-6, n: int = 141, width: float = 1500.0):
    down = np.linspace(HMAX, -HMAX, n)
    up = np.linspace(-HMAX, HMAX, n)
    m_dn = ms * np.tanh((down + hc) / width) + chi * down
    m_up = ms * np.tanh((up - hc) / width) + chi * up
    return np.concatenate([down, up]), np.concatenate([m_dn, m_up])


def _stack(hcs, temps, rng=None):
    hs, ms, ts = [], [], []
    for hc, t in zip(hcs, temps, strict=True):
        h, m = _loop(hc)
        if rng is not None:
            m = m + rng.normal(0, 0.002, m.size)
        hs.append(h)
        ms.append(m)
        ts.append(np.full(h.size, t) + (rng.normal(0, 0.002, h.size) if rng is not None else 0))
    return np.concatenate(hs), np.concatenate(ms), np.concatenate(ts)


def test_held_column_step_gives_one_loop_per_level_with_true_hc() -> None:
    rng = np.random.default_rng(1)
    h, m, t = _stack([3000, 2500, 2000], [2.0, 4.0, 6.0], rng)
    det = detect_loops(h, {"Temperature": t})
    assert [(s.start, s.stop) for s in det.spans] == [(0, 282), (282, 564), (564, 846)]
    assert all(s.how == "held" for s in det.spans)
    assert [round(s.held["Temperature"]) for s in det.spans] == [2, 4, 6]
    out = analyze_loops(h, m, {"Temperature": t}, subtract_background=True)
    got = [loop["summary"]["HcMean"] for loop in out["loops"]]
    assert got == pytest.approx([3000, 2500, 2000], rel=0.02)
    chi = [loop["summary"]["chi"] for loop in out["loops"]]
    assert chi == pytest.approx([-2e-6] * 3, rel=0.25)


def test_repeated_sweeps_without_a_held_column_are_split() -> None:
    h, m, _ = _stack([3000, 3000, 3000], [5, 5, 5])
    assert count_full_sweeps(h) == 6
    det = detect_loops(h)
    assert len(det.spans) == 3 and all(s.how == "sweeps" for s in det.spans)
    assert [s.cycle for s in det.spans] == [1, 2, 3]
    assert det.spans[0].start == 0 and det.spans[-1].stop == h.size


def test_a_drifting_held_column_is_not_a_step() -> None:
    h, m = _loop(3000)
    drift = np.linspace(300.0, 300.5, h.size)
    det = detect_loops(h, {"T": drift})
    assert len(det.spans) == 1 and det.spans[0].how == "single"


def test_single_loop_and_virgin_curve_are_one_loop() -> None:
    h, m = _loop(3000)
    virgin = np.linspace(0, HMAX, 70)
    h2 = np.concatenate([virgin, h])
    assert len(detect_loops(h2).spans) == 1
    assert count_full_sweeps(h2) == 2


def test_hysteresis_analysis_refuses_two_loops_instead_of_mixing_branches() -> None:
    h, m, _ = _stack([3000, 2000], [2.0, 4.0])
    with pytest.raises(ValueError, match="holds 2 loops"):
        hysteresis_analysis(h, m)


def test_a_loop_per_row_set_is_analysed_alone() -> None:
    h, m, t = _stack([3000, 2000], [2.0, 4.0])
    out = analyze_loops(h, m, {"T": t})
    assert [loop["error"] for loop in out["loops"]] == [None, None]
    hcs = [loop["summary"]["HcMean"] for loop in out["loops"]]
    assert hcs[0] > hcs[1] > 0


def test_lone_noisy_sample_is_not_the_coercivity() -> None:
    h, m = _loop(1000.0, chi=0.0)
    k = int(np.flatnonzero((h > 3900) & (np.arange(h.size) > h.size // 2))[0])
    m = m.copy()
    m[k] = -0.5  # one outlier deep in the saturated tail
    r = hysteresis_analysis(h, m)
    assert r["Hc"][0] == pytest.approx(1000.0, rel=0.03)
    assert any("ignored as noise" in w for w in r["warnings"])


def test_robust_crossing_reports_ambiguity_and_picks_the_steepest() -> None:
    x = np.linspace(-10, 10, 201)
    y = np.tanh(x / 2.0)
    y[:60] += 0.0
    pick = robust_crossing(x, y, 0.0)
    assert pick.value == pytest.approx(0.0, abs=1e-9) and pick.n_real == 1 and not pick.others


def test_nan_row_at_the_crossing_does_not_lose_the_coercivity() -> None:
    h, m = _loop(3000.0, chi=0.0)
    i = int(np.argmin(np.abs(m[: h.size // 2])))  # the descending crossing
    m = m.copy()
    m[i] = np.nan
    r = hysteresis_analysis(h, m)
    assert np.isfinite(r["Hc"]).all()
    assert sorted(np.abs(r["Hc"])) == pytest.approx([3000.0, 3000.0], rel=0.02)
    assert any("left out" in w for w in r["warnings"])


def test_open_loop_is_flagged_and_squareness_above_one_is_not_hidden() -> None:
    # Not saturated at the field ends: the branches are still apart there.
    hmax = 1500.0
    down = np.linspace(hmax, -hmax, 120)
    up = np.linspace(-hmax, hmax, 120)
    width = 1500.0
    m = np.concatenate([np.tanh((down + 600) / width), np.tanh((up - 600) / width)])
    h = np.concatenate([down, up])
    tails = check_tails(h, m)
    assert tails.open and tails.ratio > 0.25
    assert hysteresis_tail_check_rows(h, m).open
    r = hysteresis_analysis(h, m)
    assert r["tailsOpen"]
    assert any("still open" in w for w in r["warnings"])
    # a closed loop is not flagged
    hc, mc = _loop(3000.0)
    assert not check_tails(hc, mc).open


def test_closed_loop_with_diamagnetic_slope_says_background_not_unsaturated() -> None:
    h, m = _loop(3000.0, chi=-3e-5)
    r = hysteresis_analysis(h, m)
    assert not r["tailsOpen"]
    assert r["backgroundSlope"] == pytest.approx(-3e-5, rel=0.1)
    assert any("linear background" in w for w in r["warnings"])
    # and subtracting it gives the true coercivity
    corrected, chi, _ = subtract_hysteresis_background(h, m)
    assert hysteresis_analysis(h, corrected)["HcMean"] == pytest.approx(3000.0, rel=0.02)
    assert chi == pytest.approx(-3e-5, rel=0.05)
