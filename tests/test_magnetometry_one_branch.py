"""Mr and Ms known from one branch only are not reported as the loop's.

An offset of the moment adds to the one branch value as much as the quantity itself; half the
distance of the two branches removes it. With one branch the app used to show |value| with a
note, which with a 5 % offset was 5 % wrong and looked like the two-branch number.
"""

from __future__ import annotations

import numpy as np
import pytest

from quantized.calc.magnetometry import hysteresis_analysis

MS, HC, W = 1e-3, 200.0, 100.0
MR_TRUE = MS * np.tanh(HC / W)


def loop(*, bottom: float = -5000.0, offset: float = 0.0, half: bool = False):
    hd = np.arange(5000.0, bottom - 1e-9, -25.0)
    hu = np.array([]) if half else hd[::-1][1:]
    h = np.concatenate([hd, hu])
    m = np.concatenate([MS * np.tanh((hd + HC) / W), MS * np.tanh((hu - HC) / W)]) + offset
    return h, m


@pytest.mark.parametrize("offset", [0.0, 5e-5, -5e-5])
def test_full_loop_gives_ms_and_mr_free_of_the_offset(offset: float) -> None:
    r = hysteresis_analysis(*loop(offset=offset))
    assert r["MsMean"] == pytest.approx(MS, rel=1e-9)
    assert r["MrMean"] == pytest.approx(MR_TRUE, rel=1e-9)
    assert r["MShift"] == pytest.approx(offset, abs=1e-12)


@pytest.mark.parametrize("offset", [0.0, 5e-5, -5e-5])
def test_ms_from_one_tail_is_refused_and_names_the_branch(offset: float) -> None:
    # the field stops at -500 Oe: the ascending branch never reaches negative saturation
    r = hysteresis_analysis(*loop(bottom=-500.0, offset=offset))
    assert np.isnan(r["MsMean"]) and np.isnan(r["squareness"])
    assert np.isfinite(r["Ms"][0]) and np.isnan(r["Ms"][1])  # the one value is still there
    assert r["Ms"][0] == pytest.approx(MS + offset, rel=1e-9)  # and it carries the offset
    msg = [w for w in r["warnings"] if w.startswith("Ms is known from")]
    assert len(msg) == 1 and "descending branch at positive field only" in msg[0]
    assert any(
        w.startswith("Squareness undefined: Ms is not known from both") for w in r["warnings"]
    )
    assert r["MrMean"] == pytest.approx(MR_TRUE, rel=1e-6)  # Mr has both branches: unchanged


@pytest.mark.parametrize("offset", [5e-5, -5e-5])
def test_mr_from_one_branch_is_refused_not_shown_with_the_offset(offset: float) -> None:
    r = hysteresis_analysis(*loop(half=True, offset=offset))
    assert np.isnan(r["MrMean"]) and np.isnan(r["MsMean"])
    # what the old code showed: |one value|, off by the offset (5 %) and looking like the loop's
    assert abs(r["Mr"][1]) / MR_TRUE - 1 == pytest.approx(offset / MR_TRUE, rel=0.05)
    assert any("Mr is known from the descending branch only" in w for w in r["warnings"])
