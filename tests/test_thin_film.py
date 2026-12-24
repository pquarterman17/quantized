"""Thin-film deposition / implantation / metrology calculators (calc.thin_film).

Reference-value tested against the closed-form physics and the docstring
examples in ``quantized_matlab/+calc/+thinFilm`` — these are universal
formulas (Sauerbrey-style rates, Stoney, LSS), not MATLAB-idiosyncratic, so
reference-value rather than golden-frozen (same rationale as test_optics /
test_electrical). No MATLAB available at test time.
"""

from __future__ import annotations

import math

import pytest

from quantized.calc import thin_film as tf
from quantized.calc.constants import constants


def test_deposition_rate_reference() -> None:
    # MATLAB example: 100 Å in 60 s -> 1.667 Å/s = 10 nm/min.
    r = tf.deposition_rate(100.0, 60.0)
    assert r["rate"] == pytest.approx(100.0 / 60.0, rel=1e-12)
    assert r["rate_nm_per_min"] == pytest.approx(10.0, rel=1e-12)


def test_diffusion_length_thermal_reference() -> None:
    # L = sqrt(D*t) = sqrt(1e-13 * 3600) cm; nm = cm*1e7, um = cm*1e4.
    r = tf.diffusion_length_thermal(1e-13, 3600.0)
    assert r["L"] == pytest.approx(math.sqrt(1e-13 * 3600.0), rel=1e-12)
    assert r["L_nm"] == pytest.approx(r["L"] * 1e7, rel=1e-12)
    assert r["L_um"] == pytest.approx(r["L"] * 1e4, rel=1e-12)


def test_dose_from_current_reference() -> None:
    # dose = I*t/(q*A); MATLAB example 1 uA, 60 s, 1 cm^2.
    q = constants()["e"]
    r = tf.dose_from_current(1e-6, 60.0, 1.0)
    assert r["dose"] == pytest.approx(1e-6 * 60.0 / (q * 1.0), rel=1e-12)


def test_dose_to_concentration_reference() -> None:
    # C_peak = dose / (sqrt(2*pi) * deltaRp_cm), deltaRp nm -> cm.
    r = tf.dose_to_concentration(1e15, 80.0, 25.0)
    expected = 1e15 / (math.sqrt(2 * math.pi) * 25.0 * 1e-7)
    assert r["Cpeak"] == pytest.approx(expected, rel=1e-12)


def test_kiessig_thickness_kinematic() -> None:
    # Uncorrected t = 2*pi/deltaQ; Qc reported as NaN.
    r = tf.kiessig_thickness(0.0628)
    assert r["thickness"] == pytest.approx(2 * math.pi / 0.0628, rel=1e-12)
    assert r["thickness_nm"] == pytest.approx(r["thickness"] * 0.1, rel=1e-12)
    assert math.isnan(r["Qc"])
    assert r["thickness_raw"] == pytest.approx(r["thickness"], rel=1e-12)


def test_scherrer_grain_size_matches_dira_card_defaults() -> None:
    r = tf.scherrer_grain_size(0.5, 1.5406, 33.0)
    assert r["D"] == pytest.approx(165.70975176473607, rel=1e-12)
    assert r["D_nm"] == pytest.approx(r["D"] / 10)
    assert r["K"] == 0.9


@pytest.mark.parametrize(
    ("fwhm", "wavelength", "two_theta"),
    [
        (0.0, 1.5406, 33.0),
        (-0.1, 1.5406, 33.0),
        (float("nan"), 1.5406, 33.0),
        (0.5, 0.0, 33.0),
        (0.5, float("inf"), 33.0),
        (0.5, 1.5406, 180.0),
    ],
)
def test_scherrer_rejects_invalid_geometry(
    fwhm: float, wavelength: float, two_theta: float
) -> None:
    with pytest.raises(ValueError):
        tf.scherrer_grain_size(fwhm, wavelength, two_theta)


@pytest.mark.parametrize("edge", [{"sld": 6.3e-6}, {"qc": 0.0178}])
def test_kiessig_thickness_spacing_alone_is_not_refraction_corrected(
    edge: dict[str, float],
) -> None:
    # The old 2*pi/sqrt(dQ^2 - 4*Qc^2) gave a 100 A film several times too thick.
    r = tf.kiessig_thickness(2 * math.pi / 100.0, **edge)
    assert r["thickness"] == pytest.approx(100.0, rel=1e-12)
    assert math.isnan(r["Qc"])
    assert "fringe positions" in r["note"]


def test_kiessig_thickness_without_an_edge_has_no_note() -> None:
    assert tf.kiessig_thickness(0.0628)["note"] == ""


_QC = 0.03
_SLD = _QC**2 / (16 * math.pi)


def _fringe_q(m: int, d: float, qc2: float) -> float:
    """Exact minimum condition inside the film: sqrt(Q^2 - Qc^2) * d = 2*pi*m."""
    return math.sqrt(qc2 + (2 * math.pi * m / d) ** 2)


@pytest.mark.parametrize("edge", [{"sld": _SLD}, {"qc": _QC}])
@pytest.mark.parametrize(("m1", "m2"), [(1, 2), (2, 3), (3, 7), (10, 25)])
def test_kiessig_positions_recover_the_film_thickness(
    m1: int, m2: int, edge: dict[str, float]
) -> None:
    q1, q2 = _fringe_q(m1, 100.0, _QC**2), _fringe_q(m2, 100.0, _QC**2)
    r = tf.kiessig_thickness(q1=q1, q2=q2, delta_m=m2 - m1, **edge)
    assert r["thickness"] == pytest.approx(100.0, rel=1e-9)
    assert r["thickness_nm"] == pytest.approx(10.0, rel=1e-9)
    assert r["thickness_raw"] == pytest.approx(2 * math.pi * (m2 - m1) / (q2 - q1), rel=1e-12)
    assert r["correction"] == pytest.approx(100.0 - r["thickness_raw"], abs=1e-7)
    assert r["correction"] < 0  # refraction always makes the raw value too thick
    assert r["correction_percent"] == pytest.approx(
        100 * r["correction"] / r["thickness_raw"], rel=1e-12
    )
    assert r["Qc"] == pytest.approx(_QC, rel=1e-12)
    assert r["note"] == ""


def test_kiessig_positions_with_a_negative_sld() -> None:
    qc2 = -(_QC**2)
    q1, q2 = _fringe_q(3, 100.0, qc2), _fringe_q(5, 100.0, qc2)
    r = tf.kiessig_thickness(q1=q1, q2=q2, delta_m=2, sld=-_SLD)
    assert r["thickness"] == pytest.approx(100.0, rel=1e-9)
    assert r["correction"] > 0
    assert math.isnan(r["Qc"])


@pytest.mark.parametrize(
    ("kwargs", "message"),
    [
        ({"q1": 0.03, "q2": 0.1, "qc": 0.03}, "critical edge"),
        ({"q1": 0.01, "q2": 0.02, "qc": 0.03}, "critical edge"),
        ({"q1": 0.1, "q2": 0.1, "qc": 0.03}, "greater than Q1"),
        ({"q1": 0.2, "q2": 0.1, "qc": 0.03}, "greater than Q1"),
        ({"q1": 0.1, "q2": 0.2, "qc": 0.03, "delta_m": 0}, "delta_m"),
        ({"q1": 0.1, "q2": 0.2}, "SLD or Qc"),
        ({"q1": 0.1, "q2": 0.2, "qc": 0.03, "sld": _SLD}, "SLD or Qc"),
        ({"q1": 0.1, "qc": 0.03}, "both Q1 and Q2"),
        ({"q1": 0.1, "q2": 0.2, "qc": 0.03, "delta_q": 0.06}, "not both"),
        ({"q1": 0.0, "q2": 0.2, "sld": 0.0}, "Q1"),
        ({"q1": 0.1, "q2": float("inf"), "qc": 0.03}, "finite"),
        ({"q1": 0.1, "q2": 0.2, "sld": -1e308}, "too close"),
        ({"delta_q": 0.06, "delta_m": 2}, "needs Q1 and Q2"),
        ({}, "give deltaQ"),
    ],
)
def test_kiessig_positions_validation(kwargs: dict[str, float], message: str) -> None:
    with pytest.raises(ValueError, match=message):
        tf.kiessig_thickness(**kwargs)  # type: ignore[arg-type]


def test_multilayer_thermal_conductivity_reference() -> None:
    # Series < min(k); parallel = thickness-weighted mean.
    r = tf.multilayer_thermal_conductivity([100.0, 50.0], [1.4, 148.0])
    k_series = 150.0 / (100.0 / 1.4 + 50.0 / 148.0)
    k_parallel = (1.4 * 100.0 + 148.0 * 50.0) / 150.0
    assert r["k_series"] == pytest.approx(k_series, rel=1e-12)
    assert r["k_parallel"] == pytest.approx(k_parallel, rel=1e-12)
    assert r["total_thickness"] == pytest.approx(150.0, rel=1e-12)
    assert r["n_layers"] == 2
    # Series bound below parallel, both bracketed by the layer extremes.
    assert r["k_series"] < r["k_parallel"]


def test_multilayer_thermal_size_mismatch_raises() -> None:
    with pytest.raises(ValueError):
        tf.multilayer_thermal_conductivity([100.0, 50.0], [1.4])


def test_projected_range_runs_and_is_positive() -> None:
    # LSS approximation: Rp positive, straggle smaller than the range.
    r = tf.projected_range("Ar", "Si", 100.0)
    assert r["Rp"] > 0
    assert 0 < r["deltaRp"] < r["Rp"]
    assert r["warning"].startswith("Approximate")


def test_projected_range_increases_with_energy() -> None:
    lo = tf.projected_range("B", "Si", 30.0)["Rp"]
    hi = tf.projected_range("B", "Si", 100.0)["Rp"]
    assert hi > lo


def test_projected_range_unknown_symbol_raises() -> None:
    with pytest.raises(ValueError):
        tf.projected_range("Zz", "Si", 100.0)


def test_sputter_rate_reference() -> None:
    # rate = Y * (J_A/q) * M / (rho*NA) * 1e7 nm/s; Au target, 1 mA/cm^2.
    c = constants()
    expected = 2.5 * (1.0e-3 / c["e"]) * 196.97 / (19.3 * c["NA"]) * 1e7
    r = tf.sputter_rate(2.5, 1.0, 19.3, 196.97)
    assert r["rate"] == pytest.approx(expected, rel=1e-12)
    assert r["rate_nm_per_min"] == pytest.approx(r["rate"] * 60, rel=1e-12)


def test_stoney_stress_reference() -> None:
    # sigma = Es*ts^2 / (6*(1-nu)*tf*R); 100 nm film on 500 um Si, R = 10 m.
    r = tf.stoney_stress(130e9, 0.28, 500e-6, 100e-9, 10.0)
    expected = (130e9 * (500e-6) ** 2) / (6 * (1 - 0.28) * 100e-9 * 10.0)
    assert r["stress"] == pytest.approx(expected, rel=1e-12)
    assert r["stress_MPa"] == pytest.approx(expected * 1e-6, rel=1e-12)
    assert r["stress_GPa"] == pytest.approx(expected * 1e-9, rel=1e-12)


def test_stoney_stress_sign_follows_curvature() -> None:
    tensile = tf.stoney_stress(130e9, 0.28, 500e-6, 100e-9, 10.0)["stress"]
    compressive = tf.stoney_stress(130e9, 0.28, 500e-6, 100e-9, -10.0)["stress"]
    assert tensile > 0 > compressive
    assert tensile == pytest.approx(-compressive, rel=1e-12)


def test_stoney_stress_zero_radius_raises() -> None:
    with pytest.raises(ValueError):
        tf.stoney_stress(130e9, 0.28, 500e-6, 100e-9, 0.0)


def test_thermal_mismatch_strain_only() -> None:
    # strain = (alphaFilm - alphaSub)*deltaT; no E -> stress NaN.
    r = tf.thermal_mismatch_strain(17e-6, 3e-6, -500.0)
    assert r["strain"] == pytest.approx((3e-6 - 17e-6) * -500.0, rel=1e-12)
    assert math.isnan(r["stress_MPa"])
    # The film expands more than the substrate: in tension after cooling.
    assert r["description"] == "tensile"


def test_thermal_mismatch_strain_with_stress() -> None:
    # stress = E*strain/(1-nu); MPa = Pa*1e-6.
    r = tf.thermal_mismatch_strain(17e-6, 3e-6, -500.0, e=200e9, nu=0.28)
    strain = (3e-6 - 17e-6) * -500.0
    assert r["stress_MPa"] == pytest.approx((200e9 * strain / (1 - 0.28)) * 1e-6, rel=1e-12)
    assert r["description"] == "tensile"


def test_thermal_mismatch_tensile_and_none() -> None:
    assert tf.thermal_mismatch_strain(17e-6, 3e-6, 500.0)["description"] == "compressive"
    assert tf.thermal_mismatch_strain(5e-6, 5e-6, 500.0)["description"] == "none"


def test_positive_input_validation() -> None:
    with pytest.raises(ValueError):
        tf.deposition_rate(0.0, 60.0)
    with pytest.raises(ValueError):
        tf.diffusion_length_thermal(1e-13, 0.0)
    with pytest.raises(ValueError):
        tf.dose_from_current(1e-6, 60.0, 0.0)
    with pytest.raises(ValueError):
        tf.kiessig_thickness(0.0)
    with pytest.raises(ValueError):
        tf.sputter_rate(0.0, 1.0, 19.3, 196.97)


# ── Sauerbrey (QCM) ──────────────────────────────────────────────────────────
def test_sauerbrey_5mhz_sensitivity_factor_reference() -> None:
    # Canonical 5 MHz AT-cut quartz sensitivity factor Cf ~= 56.6 Hz*cm^2/ug.
    r = tf.sauerbrey(-10.0, 5e6)
    assert r["Cf_hz_cm2_ug"] == pytest.approx(56.6, abs=0.05)
    assert r["Cf"] == pytest.approx(r["Cf_hz_cm2_ug"] * 1e6, rel=1e-12)


def test_sauerbrey_negative_delta_f_gives_positive_areal_mass() -> None:
    r = tf.sauerbrey(-10.0, 5e6)
    assert r["areal_mass"] > 0
    assert r["areal_mass_ng_cm2"] == pytest.approx(r["areal_mass"] * 1e9, rel=1e-12)


def test_sauerbrey_areal_mass_scales_linearly_with_delta_f() -> None:
    r1 = tf.sauerbrey(-10.0, 5e6)
    r2 = tf.sauerbrey(-20.0, 5e6)
    assert r2["areal_mass"] == pytest.approx(2.0 * r1["areal_mass"], rel=1e-12)


def test_sauerbrey_with_area_and_density_gives_thickness() -> None:
    r = tf.sauerbrey(-10.0, 5e6, area=1.0, density=2.0)
    assert r["delta_m"] == pytest.approx(r["areal_mass"] * 1.0, rel=1e-12)
    assert r["thickness"] == pytest.approx(r["delta_m"] / (2.0 * 1.0), rel=1e-12)
    assert r["thickness_nm"] == pytest.approx(r["thickness"] * 1e7, rel=1e-12)


def test_sauerbrey_rejects_bad_inputs() -> None:
    with pytest.raises(ValueError):
        tf.sauerbrey(-10.0, 0.0)
    with pytest.raises(ValueError):
        tf.sauerbrey(-10.0, 5e6, area=0.0)
    with pytest.raises(ValueError):
        tf.sauerbrey(-10.0, 5e6, area=1.0, density=-1.0)
