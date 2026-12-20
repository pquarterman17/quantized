"""fft_thickness reads its x axis by name: 2-theta degrees, or Q in 1/A or 1/nm.

Regression: a .refl scan with Qz in 1/Angstrom was read as 2-theta degrees and
reported 27.92 nm for fringes that give about 15 nm. The truth below is the
fringe period 2*pi/t, built here directly (not by the function under test).
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.reductions import fft_thickness

LAM = 1.5406
T_A = 150.0  # 15 nm


def _q_scan(n: int = 400) -> tuple[np.ndarray, np.ndarray]:
    q = np.linspace(0.02, 0.32, n)  # 1/A
    return q, 500.0 * (1.0 + 0.45 * np.cos(q * T_A)) + 50.0


def test_q_per_angstrom_gives_the_fringe_thickness() -> None:
    q, y = _q_scan()
    r = fft_thickness(q, y, x_axis="q_inv_angstrom")
    assert r["thickness_nm"] == pytest.approx(15.0, abs=0.6)
    assert r["x_axis"] == "q_inv_angstrom"


def test_q_per_nm_gives_the_same_thickness_and_range_is_in_nm() -> None:
    q, y = _q_scan()
    r = fft_thickness(q * 10.0, y, x_axis="q_inv_nm", two_theta_min=0.3, two_theta_max=3.0)
    assert r["thickness_nm"] == pytest.approx(15.0, abs=0.8)
    assert r["two_theta_range"] == [0.3, 3.0]


def test_two_theta_still_works_and_matches_q_route() -> None:
    q, y = _q_scan()
    tt = 2.0 * np.rad2deg(np.arcsin(q * LAM / (4.0 * math.pi)))
    r = fft_thickness(tt, y, LAM)
    assert r["thickness_nm"] == pytest.approx(15.0, abs=1.0)


def test_q_read_as_two_theta_is_refused_not_misreported() -> None:
    q, y = _q_scan()
    # The old behaviour fed Q values to the degrees branch. Values that small are
    # legal degrees, so the caller must say Q; the axis names are the contract.
    with pytest.raises(ValueError, match="x_axis must be one of"):
        fft_thickness(q, y, LAM, x_axis="q")
    with pytest.raises(ValueError, match="not a 2-theta axis"):
        fft_thickness(q * 1000.0, y, LAM)  # 20..320 "degrees"


def test_q_needs_no_wavelength_but_two_theta_does() -> None:
    q, y = _q_scan()
    fft_thickness(q, y, None, x_axis="q_inv_angstrom")
    with pytest.raises(ValueError, match="wavelength"):
        fft_thickness(np.linspace(10, 40, 200), y[:200])


def test_thickness_below_q_range_resolution_is_refused() -> None:
    q = np.linspace(0.02, 0.06, 200)  # 2*pi/0.04 = 157 A = 15.7 nm resolution
    y = 500.0 * (1.0 + 0.45 * np.cos(q * 90.0)) + 50.0  # 9 nm: no full fringe
    with pytest.raises(ValueError, match="Q-range resolution|stands out|no (fringes|certain)"):
        fft_thickness(q, y, x_axis="q_inv_angstrom", max_thickness_nm=200.0)


def test_limits_are_reported() -> None:
    q, y = _q_scan()
    r = fft_thickness(q, y, x_axis="q_inv_angstrom")
    assert r["min_resolvable_nm"] == pytest.approx(2 * math.pi / (q[-1] - q[0]) / 10.0)
    assert r["max_resolvable_nm"] == pytest.approx(math.pi / (q[1] - q[0]) / 10.0)


def test_negative_q_and_repeated_x_are_refused() -> None:
    q, y = _q_scan()
    with pytest.raises(ValueError, match="negative"):
        fft_thickness(q - 0.1, y, x_axis="q_inv_angstrom")
    qd = q.copy()
    qd[5] = qd[4]
    with pytest.raises(ValueError, match="repeated"):
        fft_thickness(qd, y, x_axis="q_inv_angstrom")


def test_a_peak_outside_the_limits_is_skipped_when_one_inside_clearly_stands_out() -> None:
    # a low-frequency decay leaks into the first bins (below the resolution), under a real fringe
    q = np.linspace(0.02, 0.32, 400)
    y = 40.0 * np.exp(-q / 0.02) + 500.0 * (1.0 + 0.45 * np.cos(q * 150.0)) + 50.0
    r = fft_thickness(q, y, x_axis="q_inv_angstrom", window="none")
    if r["skipped_peaks"]:  # the leakage was the strongest: it is named, the fringe is reported
        assert r["skipped_peaks"][0]["thickness_nm"] < r["min_resolvable_nm"]
    assert r["thickness_nm"] == pytest.approx(15.0, abs=0.7)


def test_nothing_standing_out_inside_the_limits_is_refused_with_advice() -> None:
    q = np.linspace(0.007, 0.17, 89)
    y = (q / 0.007) ** -4.0  # a bare Q^-4 decay: only leakage
    with pytest.raises(ValueError, match="Q-range resolution|stands out|no (fringes|certain)"):
        fft_thickness(q, y, x_axis="q_inv_angstrom")
