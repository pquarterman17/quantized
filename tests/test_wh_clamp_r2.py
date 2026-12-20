"""Williamson-Hall: R^2 judged against the size of y, and clamped peak widths reported.

Truths come from numpy's polyfit of beta*cos(theta) on 4*sin(theta), not from the code under test.
"""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.reductions import williamson_hall

TT = np.array([30.0, 40.0, 50.0, 60.0, 70.0])


def _numpy_r2(tt: np.ndarray, fwhm_deg: np.ndarray, inst_deg: float = 0.0) -> float:
    th = np.radians(tt / 2)
    beta = np.sqrt(np.radians(fwhm_deg) ** 2 - np.radians(inst_deg) ** 2)
    x, y = 4 * np.sin(th), beta * np.cos(th)
    slope, icpt = np.polyfit(x, y, 1)
    res = y - (slope * x + icpt)
    return float(1 - np.sum(res**2) / np.sum((y - y.mean()) ** 2))


def test_r2_is_not_forced_to_one_for_small_absolute_widths() -> None:
    # Widths of a few 1e-6 degrees (a rad-scale 1e-8): ss_tot is below machine epsilon in absolute
    # terms, yet the scatter is real. The old absolute test returned exactly 1.0.
    fw = 1e-6 * np.array([3.0, 3.4, 2.7, 3.3, 2.9])
    out = williamson_hall(TT, fw)
    assert out["r2"] == pytest.approx(_numpy_r2(TT, fw), abs=1e-9)
    assert out["r2"] < 0.9


def test_r2_matches_numpy_for_ordinary_widths() -> None:
    fw = np.array([0.30, 0.34, 0.33, 0.39, 0.41])
    assert williamson_hall(TT, fw)["r2"] == pytest.approx(_numpy_r2(TT, fw), abs=1e-12)


def test_exactly_flat_data_still_reports_a_perfect_fit() -> None:
    tt = np.array([40.0, 40.0, 40.0])
    out = williamson_hall(tt, np.array([0.2, 0.2, 0.2]))
    assert out["r2"] == 1.0


def test_instrument_wider_than_every_peak_is_an_error() -> None:
    with pytest.raises(ValueError, match="instrument width .* larger than every peak"):
        williamson_hall(
            TT, np.array([0.05, 0.07, 0.06, 0.09, 0.08]), instrumental_broadening_deg=0.2
        )


def test_some_clamped_peaks_are_counted_and_named() -> None:
    fw = np.array([0.05, 0.30, 0.34, 0.39, 0.41])
    out = williamson_hall(TT, fw, instrumental_broadening_deg=0.06)
    assert out["clamped_peaks"] == 1
    assert out["warnings"] == [
        "1 of 5 peak widths are not wider than the instrument width and were set to zero "
        "width before the fit"
    ]
    # The unclamped four are still corrected in quadrature: a numpy check of one point.
    th = math.radians(TT[1] / 2)
    expect = math.sqrt(math.radians(0.30) ** 2 - math.radians(0.06) ** 2) * math.cos(th)
    assert out["plot_y"][1] == pytest.approx(expect, rel=1e-12)


def test_no_instrument_width_clamps_nothing() -> None:
    out = williamson_hall(TT, np.array([0.30, 0.34, 0.33, 0.39, 0.41]))
    assert out["clamped_peaks"] == 0
    assert out["warnings"] == []
