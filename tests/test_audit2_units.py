"""Regression tests from the second unit/formula audit (ion ranges, X-ray lines)."""

from __future__ import annotations

import pytest

from quantized.calc.ion_range import projected_range
from quantized.calc.unit_convert import unit_convert
from quantized.calc.xray_sources import ANODES


@pytest.mark.parametrize(
    ("ion", "energy_kev", "rp_nm", "drp_nm"),
    [("B", 30.0, 100.0, 37.0), ("P", 100.0, 124.0, 46.0), ("As", 100.0, 60.0, 21.0)],
)
def test_projected_range_matches_tabulated_silicon_implants(
    ion: str, energy_kev: float, rp_nm: float, drp_nm: float
) -> None:
    """Rp/straggle in Si against the standard SRIM / Gibbons range tables.

    LSS is a ~30 % estimate. The old code gave ~3e-5 nm (stopping-power units
    wrong by about 1e7) and a straggle ratio about half the tabulated one.
    """
    r = projected_range(ion, "Si", energy_kev)
    assert r["Rp"] == pytest.approx(rp_nm, rel=0.3)
    assert r["deltaRp"] == pytest.approx(drp_nm, rel=0.3)


def test_silver_kbeta_is_kbeta1() -> None:
    """Ag K-beta1 = 0.497069 A (Bearden 1967); 0.497685 A is K-beta3."""
    assert ANODES["Ag"].kb == pytest.approx(0.497069, abs=5e-6)


@pytest.mark.parametrize(
    ("value", "src", "dst", "expected"),
    [
        (60.0, "rpm", "rad/s", 6.283185307179586),
        (1.0, "Hz", "rad/s", 6.283185307179586),
        (6.283185307179586, "rad/s", "Hz", 1.0),
        (6.0, "deg/s", "rpm", 1.0),
        (1.0, "kHz", "Hz", 1000.0),
        (50.0, "1/s", "Hz", 50.0),
        # hbar * 1 rad/s = 6.582119569e-16 eV (CODATA 2018)
        (1.0, "rad/s", "eV", 6.582119569e-16),
    ],
)
def test_cycle_and_angular_rates_differ_by_two_pi(
    value: float, src: str, dst: str, expected: float
) -> None:
    """omega = 2 pi f; rpm -> rad/s used to return rpm/60 (2 pi too small)."""
    out, _ = unit_convert(value, src, dst)
    assert float(out) == pytest.approx(expected, rel=1e-8)
