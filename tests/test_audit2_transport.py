"""Regressions from the second unit/formula audit: transport, optics,
semiconductor and relaxation calculators."""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc import electrical, optics, semiconductor
from quantized.calc.relaxation import compare_relaxation


def test_hall_sweep_without_thickness_reports_no_bulk_values() -> None:
    """R_H = R_xy·t/B (Ashcroft & Mermin ch. 1): undefined without t. The old
    code assumed t = 1 cm, 1e5 too large for a 100 nm film. The sheet density
    n_s = B/(e·R_xy) needs no thickness: 6.2415e14 cm^-2 for 1 ohm/T."""
    r = electrical.hall_analysis([0.0, 1.0, 2.0], [0.0, -1.0, -2.0], sigma=100.0)
    assert math.isnan(r["r_h"])
    assert math.isnan(r["mobility"])
    assert math.isnan(r["carrier_density"])
    assert r["carrier_type"] == "electron"
    assert r["sheet_density"] == pytest.approx(6.241509e14, rel=1e-6)
    with_t = electrical.hall_analysis([0.0, 1.0], [0.0, -1.0], thickness=1e-5)
    assert with_t["carrier_density"] * 1e-5 == pytest.approx(with_t["sheet_density"], rel=1e-12)


def test_hall_sweep_rejects_non_positive_thickness() -> None:
    with pytest.raises(ValueError):
        electrical.hall_analysis([0.0, 1.0], [0.0, 1.0], thickness=-1e-5)


def test_absorption_length_is_inverse_alpha() -> None:
    """Beer-Lambert: I = I0 exp(-alpha z), absorption length 1/alpha =
    lambda/(4 pi k) (Hecht, Optics §4.8). The old value was half of that."""
    r = optics.penetration_depth(5.6, 0.39, 400.0)
    assert r["abs_length"] == pytest.approx(1.0 / r["abs_coeff"], rel=1e-12)
    assert r["abs_length"] == pytest.approx(81.6, abs=0.1)


def test_fresnel_rejects_angle_past_grazing() -> None:
    with pytest.raises(ValueError):
        optics.fresnel_coefficients(1.0, 1.5, 120.0)


def test_dielectric_rejects_negative_eps2() -> None:
    """eps2 = 2nk with n, k >= 0, so eps2 < 0 has no passive-medium root."""
    with pytest.raises(ValueError):
        optics.dielectric_to_refractive(1.0, -1.0)


def test_mobility_model_refuses_unparameterised_material() -> None:
    """GaAs electron mobility is ~8500 cm^2/Vs (Sze); the old fallback
    returned Si's ~1250 labelled GaAs."""
    with pytest.raises(ValueError):
        semiconductor.mobility_model("GaAs", 300.0, 0.0)
    assert semiconductor.mobility_model("si", 300.0, 0.0)["muE"] == pytest.approx(1252.0)


def test_vft_recovers_parameters_below_one_kelvin() -> None:
    """Synthetic Vogel-Fulcher data, tau = tau0 exp(Ea/(kB (T - T0))) with
    tau0 = 1e-6 s, Ea = 50 ueV, T0 = 0.08 K over 0.15-0.6 K. The fixed 0.5 K
    wall / 1 K clamp forced T0 <= -0.85 K."""
    kb = 8.617333e-5
    t = np.linspace(0.15, 0.6, 12)
    tau = 1e-6 * np.exp(5e-5 / (kb * (t - 0.08)))
    vft = compare_relaxation(t, tau)["vft"]
    assert vft["T0"] == pytest.approx(0.08, rel=1e-3)
    assert vft["Ea_eV"] == pytest.approx(5e-5, rel=1e-3)
    assert vft["tau0"] == pytest.approx(1e-6, rel=1e-2)


def test_hall_sweep_oe_data_read_as_tesla_errs_in_a_known_direction() -> None:
    """Pins the recheck guidance for results made from Oe data sent as tesla:
    the field axis is 1e4 too large, so the slope (hence R_H and mobility) is
    1e4 too SMALL and the carrier and sheet densities 1e4 too LARGE."""
    field_oe = [0.0, 10000.0, 20000.0]
    r_xy = [0.0, -1.0, -2.0]
    right = electrical.hall_analysis(field_oe, r_xy, thickness=1e-5, sigma=100.0, field_unit="Oe")
    wrong = electrical.hall_analysis(field_oe, r_xy, thickness=1e-5, sigma=100.0, field_unit="T")
    assert right["r_h"] == pytest.approx(-0.1, rel=1e-12)  # 1 ohm/T * 1e-5 cm * 1e4
    for key in ("r_h", "mobility"):
        assert wrong[key] == pytest.approx(right[key] * 1e-4, rel=1e-12)
    for key in ("carrier_density", "sheet_density"):
        assert wrong[key] == pytest.approx(right[key] * 1e4, rel=1e-12)
