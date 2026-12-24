"""Regression tests from the second unit/formula audit (ion ranges, X-ray lines)."""

from __future__ import annotations

import math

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


_PREFIX_FACTORS = {
    "": 1.0, "Y": 1e24, "Z": 1e21, "E": 1e18, "P": 1e15, "T": 1e12, "G": 1e9, "M": 1e6,
    "k": 1e3, "h": 1e2, "da": 1e1, "d": 1e-1, "c": 1e-2, "m": 1e-3, "u": 1e-6,
    "mu": 1e-6, "micro": 1e-6, "n": 1e-9, "p": 1e-12, "f": 1e-15, "a": 1e-18,
}
_ANGLE_RAD = {
    "rad": 1.0, "mrad": 1e-3, "deg": math.pi / 180,
    "arcmin": math.pi / 10800, "arcsec": math.pi / 648000,
}
# Every angular rate and cycle rate, as (unit, value of one of it in Hz).
_RATES = [
    (f"{p}{a}/s", pf * rad / (2 * math.pi))
    for p, pf in _PREFIX_FACTORS.items()
    for a, rad in _ANGLE_RAD.items()
] + [
    (f"{p}{c}", pf * hz)
    for p, pf in _PREFIX_FACTORS.items()
    for c, hz in (("Hz", 1.0), ("rpm", 1.0 / 60.0))
]


@pytest.mark.parametrize(("src", "hz"), _RATES)
def test_every_prefixed_rate_converts_to_and_from_hz(src: str, hz: float) -> None:
    """Mrad/s, krad/s, urad/s, mdeg/s ... used to convert 1:1 against Hz."""
    out, _ = unit_convert(1.0, src, "Hz")
    assert float(out) == pytest.approx(hz, rel=1e-12)
    back, _ = unit_convert(1.0, "Hz", src)
    assert float(back) == pytest.approx(1.0 / hz, rel=1e-12)


def test_every_pair_of_rates_agrees_with_the_route_through_hz() -> None:
    for src, hz_src in _RATES:
        for dst, hz_dst in _RATES:
            out, _ = unit_convert(1.0, src, dst)
            assert float(out) == pytest.approx(hz_src / hz_dst, rel=1e-12), (src, dst)


@pytest.mark.parametrize("src", ["rad/s", "krad/s", "Mrad/s", "urad/s", "mdeg/s", "kHz", "krpm"])
def test_prefixed_rates_bridge_to_energy_with_h(src: str) -> None:
    """E = h f: the bridge must see the same cycles per second as the Hz route."""
    hz = dict(_RATES)[src]
    out, _ = unit_convert(1.0, src, "eV")
    assert float(out) == pytest.approx(hz * 4.135667696e-15, rel=1e-8)
    back, _ = unit_convert(float(out), "eV", src)
    assert float(back) == pytest.approx(1.0, rel=1e-12)


@pytest.mark.parametrize(
    ("ion", "target", "energy_kev", "reason"),
    [
        ("H", "Si", 100.0, "lighter than boron"),
        ("He", "Si", 100.0, "lighter than boron"),
        ("B", "Si", 1000.0, "energy outside"),
        ("Ar", "Si", 5.0, "energy outside"),
        ("B", "W", 100.0, "much lighter than the target"),
        ("Ar", "C", 100.0, "light target"),
    ],
)
def test_projected_range_outside_its_checked_range_says_so(
    ion: str, target: str, energy_kev: float, reason: str
) -> None:
    """H at 100 keV in Si is about 900 nm; the estimate says ~120 nm."""
    r = projected_range(ion, target, energy_kev)
    assert r["inRange"] is False
    assert r["warning"].startswith("OUT OF RANGE")
    assert reason in r["warning"]


@pytest.mark.parametrize("ion", ["B", "P", "Ar", "Ga", "As", "Sb"])
@pytest.mark.parametrize("energy_kev", [10.0, 200.0])
def test_projected_range_inside_its_checked_range_is_not_flagged(
    ion: str, energy_kev: float
) -> None:
    r = projected_range(ion, "Si", energy_kev)
    assert r["inRange"] is True
    assert r["warning"].startswith("Approximate")
