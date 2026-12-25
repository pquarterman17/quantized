"""Force-curve numbers against curves built here from the textbook laws (the
indentation of every point is solved with scipy's ``brentq``, independently of
``calc.force_indent``)."""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray
from scipy.optimize import brentq

from quantized.calc import force_mechanics
from quantized.calc.force_curve import ForceSettings, analyze_force_curve
from quantized.calc.force_header import header_hints
from quantized.calc.force_indent import deflection, deflection_slopes

E_PA, NU, R_M, K, SENS = 20e6, 0.3, 100e-9, 0.5, 60.0


def _hertz_curve(
    stiffen_nm: float, seed: int = 0, noise_nm: float = 0.05
) -> tuple[tuple[NDArray[np.float64], ...], tuple[NDArray[np.float64], ...]]:
    """Hertz sphere up to ``stiffen_nm`` of indentation, much stiffer beyond it.
    Contact at Z = 0, Z grows toward the sample."""
    es = E_PA / (1 - NU**2)
    z = np.linspace(-300.0, 80.0, 1200)

    def bend(p: float) -> float:
        def balance(ind: float) -> float:
            f = 4 / 3 * es * np.sqrt(R_M) * (ind * 1e-9) ** 1.5
            if ind > stiffen_nm:
                f *= 1 + 3 * (ind - stiffen_nm) / stiffen_nm
            return float(f - K * (p - ind) * 1e-9)

        return 0.0 if p <= 0 else float(p - brentq(balance, 0.0, p))

    d = np.array([bend(float(p)) for p in z])
    rng = np.random.default_rng(seed)
    approach = (d + rng.normal(0, noise_nm, len(d))) / SENS
    retract = (d[::-1] + rng.normal(0, noise_nm, len(d))) / SENS
    return (z, approach), (z[::-1], retract)


@pytest.mark.parametrize("limit", [5.0, 10.0, 15.0])
def test_the_indentation_limit_is_measured_from_the_fitted_contact_point(limit: float) -> None:
    approach, retract = _hertz_curve(stiffen_nm=limit)
    st = ForceSettings(
        spring_constant=K, sensitivity=SENS, model="hertz", tip_radius_nm=R_M * 1e9,
        poisson=NU, fit_max_indent_nm=limit,
    )  # fmt: skip
    res = analyze_force_curve(approach, retract, st)
    q = res.q["modulus"]
    assert q.value == pytest.approx(E_PA / 1e6, rel=0.05)
    deepest = float(q.source.split("indentation to ")[1].split()[0])
    assert deepest <= limit * 1.02


@pytest.mark.parametrize("text", ["5,339 N/m", "1,000 pN/nm"])
def test_a_comma_in_a_header_number_is_not_cut_off(text: str) -> None:
    assert "spring_constant" not in header_hints({"wsxm_force_constant": text})


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_a_dmt_fit_keeps_to_the_indentation_limit(seed: int) -> None:
    e_mpa, r_nm, k, fa_nn, limit = 5.0, 100.0, 2.0, 10.0, 20.0
    es = e_mpa * 1e6 / (1 - NU**2)
    z = np.linspace(-300.0, 80.0, 2000)

    def bend(p: float) -> float:
        def balance(ind: float) -> float:
            f = 4 / 3 * es * np.sqrt(r_nm * 1e-9) * (ind * 1e-9) ** 1.5 * 1e9 - fa_nn  # nN
            return float(f - k * (p - ind))

        return 0.0 if p <= 0 else float(p - brentq(balance, 0.0, p + fa_nn / k + 1))

    d = np.array([bend(float(p)) for p in z])
    rng = np.random.default_rng(seed)
    approach = (z, (d + rng.normal(0, 0.1, len(d))) / SENS)
    retract = (z[::-1], (d[::-1] + rng.normal(0, 0.1, len(d))) / SENS)
    st = ForceSettings(
        spring_constant=k, sensitivity=SENS, model="dmt", tip_radius_nm=r_nm, poisson=NU,
        fit_max_indent_nm=limit,
    )  # fmt: skip
    q = analyze_force_curve(approach, retract, st).q["modulus"]
    assert q.value == pytest.approx(e_mpa, rel=0.12)
    assert float(q.source.split("indentation to ")[1].split()[0]) <= limit * 1.1


@pytest.mark.parametrize("seed", [0, 1])
def test_a_window_reaching_into_stiffened_data_does_not_justify_itself(seed: int) -> None:
    """A deep window over the stiff part puts the fitted contact point late, which would
    let it pass as inside the limit (9.6 MPa for a 2 MPa sample)."""
    e_pa, r_m, k, limit = 2e6, 500e-9, 3.0, 25.0
    es = e_pa / (1 - NU**2)
    z = np.linspace(-300.0, 80.0, 1200)

    def bend(p: float) -> float:
        def balance(ind: float) -> float:
            f = 4 / 3 * es * np.sqrt(r_m) * (ind * 1e-9) ** 1.5
            if ind > limit:
                f *= 1 + 3 * (ind - limit) / limit
            return float(f - k * (p - ind) * 1e-9)

        return 0.0 if p <= 0 else float(p - brentq(balance, 0.0, p))

    d = np.array([bend(float(p)) for p in z])
    rng = np.random.default_rng(seed)
    approach = (z, (d + rng.normal(0, 0.05, len(d))) / SENS)
    retract = (z[::-1], (d[::-1] + rng.normal(0, 0.05, len(d))) / SENS)
    st = ForceSettings(
        spring_constant=k, sensitivity=SENS, model="hertz", tip_radius_nm=r_m * 1e9,
        poisson=NU, fit_max_indent_nm=limit,
    )  # fmt: skip
    q = analyze_force_curve(approach, retract, st).q["modulus"]
    assert q.value == pytest.approx(e_pa / 1e6, rel=0.05)


def _stiffening_cone(
    e_pa: float, half_angle: float, k: float, limit: float, noise_nm: float
) -> tuple[tuple[NDArray[np.float64], ...], tuple[NDArray[np.float64], ...]]:
    """Sneddon cone, stiffer past ``limit``; the travel follows from the indentation directly."""
    a = 2 / np.pi * np.tan(np.deg2rad(half_angle)) * e_pa * 1e-9 / (1 - NU**2)  # nN/nm^2
    ind = np.linspace(0.0, 60.0, 60001)
    force = a * ind**2 * np.where(ind > limit, 1 + 3 * (ind - limit) / limit, 1.0)
    keep = force <= 5.0
    travel, bend = ind[keep] + force[keep] / k, force[keep] / k
    z = np.linspace(-300.0, float(travel[-1]), 1000)
    d = np.where(z > 0, np.interp(z, travel, bend), 0.0)
    rng = np.random.default_rng(0)
    return (
        (z, (d + rng.normal(0, noise_nm, len(d))) / SENS),
        (z[::-1], (d[::-1] + rng.normal(0, noise_nm, len(d))) / SENS),
    )


def test_a_first_window_past_the_limit_ends_the_search() -> None:
    """The first window that determines a modulus already ran past the limit; a deeper one,
    whose contact point came out late, then passed as inside (6.8 MPa for a 1 MPa sample)."""
    approach, retract = _stiffening_cone(1e6, 18.0, 0.1, 10.0, 0.05)
    st = ForceSettings(
        spring_constant=0.1, sensitivity=SENS, model="sneddon", half_angle_deg=18.0,
        poisson=NU, fit_max_indent_nm=10.0,
    )  # fmt: skip
    q = analyze_force_curve(approach, retract, st).q["modulus"]
    assert q.value is None or q.value == pytest.approx(1.0, rel=0.2)
    assert q.value is not None or "limit" in q.note


@pytest.mark.parametrize("power", [1.5, 2.0])
def test_the_slopes_of_the_deflection_match_finite_differences(power: float) -> None:
    q, at = np.linspace(-5.0, 40.0, 31), (0.3, 2.0)
    by_q, by_a, by_fa = deflection_slopes(q, 1.2, *at, power)
    h = 1e-6
    num_q = (deflection(q + h, 1.2, *at, power) - deflection(q - h, 1.2, *at, power)) / (2 * h)
    num_a = deflection(q, 1.2, 0.3 + h, 2.0, power) - deflection(q, 1.2, 0.3 - h, 2.0, power)
    num_fa = deflection(q, 1.2, 0.3, 2.0 + h, power) - deflection(q, 1.2, 0.3, 2.0 - h, power)
    assert by_q == pytest.approx(num_q, abs=1e-6)
    assert by_a == pytest.approx(num_a / (2 * h), abs=1e-6)
    assert by_fa == pytest.approx(num_fa / (2 * h), abs=1e-6)


def test_the_limit_search_stays_cheap(monkeypatch: pytest.MonkeyPatch) -> None:
    """Model evaluations of a DMT fit with a limit (each solves the force balance at every
    point): over 60,000 before, half a minute for one curve of 1000 points."""
    es, k, fa = 20e-3 / (1 - NU**2), 0.1, 10.0  # nN/nm^2, N/m, nN
    ind = np.linspace(0.0, 30.0, 30001)
    force = 4 / 3 * es * np.sqrt(500.0) * ind**1.5 * np.where(ind > 10, 0.3 * ind - 2, 1.0) - fa
    keep = force <= 5.0
    travel, bend = ind[keep] + force[keep] / k, force[keep] / k
    order = np.argsort(travel, kind="stable")
    z = np.linspace(-300.0, float(travel[-1]), 1000)
    d = np.where(z > 0, np.interp(z, travel[order], bend[order]), 0.0)
    rng = np.random.default_rng(0)
    approach = (z, (d + rng.normal(0, 0.05, len(d))) / SENS)
    retract = (z[::-1], (d[::-1] + rng.normal(0, 0.05, len(d))) / SENS)
    calls = 0
    real = force_mechanics.deflection

    def counted(*args: object) -> NDArray[np.float64]:
        nonlocal calls
        calls += 1
        return real(*args)  # type: ignore[arg-type]

    monkeypatch.setattr(force_mechanics, "deflection", counted)
    st = ForceSettings(
        spring_constant=k, sensitivity=SENS, model="dmt", tip_radius_nm=500.0, poisson=NU,
        fit_max_indent_nm=10.0,
    )  # fmt: skip
    analyze_force_curve(approach, retract, st)
    assert 0 < calls < 15_000
