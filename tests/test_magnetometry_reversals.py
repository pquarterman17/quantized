"""A small deliberate reversal of the field is a turn; readback jitter is not.

The old tolerance was six median steps clamped to 1-5 % of the field range, so a minor loop or
a short reversal sweep under 1 % of the range (100 Oe on a +-5 kOe loop) was merged into the
main branch. The tolerance now comes from the measured scatter of the readings.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetometry import hysteresis_analysis
from quantized.calc.magnetometry_branches import reversal_tolerance, split_branches, split_runs


def sweep(step: float, back: float, jitter: float = 0.0, seed: int = 0) -> tuple[np.ndarray, int]:
    """+5000 -> -150 -> back up by ``back`` -> -5000 -> +5000, and the row of the first turn."""
    down1 = np.arange(5000.0, -150.0 - 1e-9, -step)
    up = np.arange(-150.0, -150.0 + back + 1e-9, step)[1:]
    top = up[-1] if up.size else -150.0
    down2 = np.arange(top - step, -5000.0 - 1e-9, -step)
    asc = np.arange(-5000.0 + step, 5000.0 + 1e-9, step)
    h = np.concatenate([down1, up, down2, asc])
    if jitter:
        h = h + jitter * np.random.default_rng(seed).standard_normal(h.size)
    return h, down1.size - 1


@pytest.mark.parametrize(
    ("step", "back"), [(5.0, 30.0), (5.0, 60.0), (5.0, 100.0), (25.0, 100.0), (25.0, 500.0)]
)
def test_a_reversal_under_one_percent_of_the_range_is_a_turn(step: float, back: float) -> None:
    h, first = sweep(step, back)
    turns = [a for a, _ in split_runs(h)[1:]]
    assert len(turns) == 3, (step, back, turns)
    assert turns[0] == first  # the reversal starts at the extreme where the field came back


@pytest.mark.parametrize(("step", "jitter"), [(2.0, 5.0), (5.0, 10.0), (5.0, 20.0), (10.0, 30.0)])
def test_readback_jitter_larger_than_the_step_is_still_not_a_turn(
    step: float, jitter: float
) -> None:
    # 100 sweeps each: the old tolerance (1 % of the range) let 10/200 of the 20 Oe ones split
    for seed in range(100):
        h, _ = sweep(step, 0.0, jitter, seed)
        assert len(split_runs(h)) == 2, (seed, split_runs(h))


@pytest.mark.parametrize("jitter", [0.0, 2.0, 5.0])
def test_a_two_percent_reversal_is_found_through_jitter(jitter: float) -> None:
    for seed in range(40):
        h, _ = sweep(5.0, 200.0, jitter, seed)
        assert len(split_runs(h)) == 4


def test_a_wiggle_of_one_or_two_steps_in_a_clean_sweep_is_not_a_turn() -> None:
    h, _ = sweep(25.0, 50.0)  # two steps back
    assert len(split_runs(h)) == 2


def test_tolerance_is_the_noise_not_a_share_of_the_range() -> None:
    clean, _ = sweep(5.0, 0.0)
    assert reversal_tolerance(clean) == pytest.approx(15.0)  # three steps, no jitter
    noisy, _ = sweep(5.0, 0.0, jitter=10.0)
    assert 60.0 < reversal_tolerance(noisy) < 120.0  # about nine times the 10 Oe scatter


def test_the_minor_reversal_is_reported_and_the_main_branches_stay_the_longest() -> None:
    h, _ = sweep(5.0, 60.0)
    m = 1e-3 * np.tanh(h / 400.0)
    br = split_branches(h, m)
    assert (
        len(br.desc_runs) == 2 and len(br.asc_runs) == 2
    )  # each direction: main and the small one
    assert br.asc_runs[0][1] - br.asc_runs[0][0] > 1000  # the main ascending sweep ranks first
    assert br.asc_runs[1] == (1030, 1042)  # the 60 Oe reversal, kept apart
    assert br.notes and "changes direction 3 times" in br.notes[0]
    # the reversal cuts the descending sweep in two: the loop is still read, and it says so
    r = hysteresis_analysis(h, m)
    assert r["HcMean"] == pytest.approx(0.0, abs=1.0)  # tanh(h/400) has no coercivity
    assert any("changes direction 3 times" in w for w in r["warnings"])
