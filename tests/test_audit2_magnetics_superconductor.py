"""Audit of the superconductor calculator: preset data and explicit-override handling."""

from __future__ import annotations

import math

import pytest

from quantized.calc import superconductor as sc

PHI0_G_CM2 = 2.067833848e-7  # CODATA 2018 magnetic flux quantum, in Mx


def _hc_from_gl(lambda_nm: float, xi_nm: float) -> float:
    """Tinkham Eq. 4.20: Hc = Phi0 / (2*sqrt(2)*pi*lambda*xi), Oe."""
    return PHI0_G_CM2 / (2 * math.sqrt(2) * math.pi * lambda_nm * 1e-7 * xi_nm * 1e-7)


def test_nbn_thermodynamic_field_agrees_with_its_lambda_and_xi() -> None:
    """NbN: lambda0 = 200 nm, xi0 = 5 nm give Hc = 2.33 kOe (the preset had 80 kOe)."""
    nbn = sc.material_presets("NbN")
    assert nbn["Hc0"] == pytest.approx(_hc_from_gl(nbn["lambda0"], nbn["xi0"]), rel=0.01)
    r = sc.critical_fields(material="NbN", t=0.0)
    assert r["Hc1"] < r["Hc"] < r["Hc2"]


@pytest.mark.parametrize("material", ["YBCO", "MgB2"])
def test_untabulated_hc0_is_not_reported_as_zero(material: str) -> None:
    """Hc0 = 0 is the "not tabulated" sentinel; a zero Hc or Jd is not a physical answer."""
    r = sc.critical_fields(material=material, t=4.2)
    assert math.isnan(r["Hc"])
    assert r["Hc2"] > 0 and r["type"] == "II"
    with pytest.raises(ValueError, match="Hc0"):
        sc.depairing_current(material=material, t=4.2)
    with pytest.raises(ValueError, match="Hc0"):
        sc.depairing_current(0.0, 150.0, 92.0, 4.2)


def test_explicit_tc_sets_preset_lambda_and_xi_temperature_dependence() -> None:
    """Hc2 = Phi0/(2 pi xi(T)^2), xi(T) = xi0/sqrt(1-(T/Tc)^2) with the GIVEN Tc (8 K, not 9.25)."""
    r = sc.critical_fields(material="Nb", tc=8.0, t=4.0)
    xi_cm = 38e-7 / math.sqrt(1 - 0.5**2)
    lam_cm = 39e-7 / math.sqrt(1 - 0.5**4)
    assert r["Hc2"] == pytest.approx(PHI0_G_CM2 / (2 * math.pi * xi_cm**2), rel=1e-9)
    kappa = lam_cm / xi_cm
    hc1 = PHI0_G_CM2 / (4 * math.pi * lam_cm**2) * (math.log(kappa) + 0.5)
    assert r["Hc1"] == pytest.approx(hc1, rel=1e-9)


def test_depairing_current_honours_explicit_overrides_with_a_material() -> None:
    """J = 10 Hc / (3 sqrt6 pi lambda) [A/cm^2]; an explicit Hc0/lambda0 must replace the preset."""
    r = sc.depairing_current(3000.0, 100.0, None, 0.0, material="Nb")
    expected = 10 * 3000.0 / (3 * math.sqrt(6) * math.pi * 100e-7)
    assert r["Jd"] == pytest.approx(expected, rel=1e-9)


def test_low_kappa_override_is_type_i() -> None:
    """kappa < 1/sqrt(2) is type I (Ginzburg-Landau boundary)."""
    assert sc.critical_fields(500.0, 5.0, 1.0, kappa=0.3)["type"] == "I"
    assert sc.critical_fields(500.0, 5.0, 1.0, kappa=3.0)["type"] == "II"
