"""Golden parity vs MATLAB ``+calc/+thinFilm`` (DiraCulator ``buildThinFilmTab``).

Frozen by the DIRACULATOR_AUDIT P1 campaign on 2026-08-21 using
``tools/matlab/freeze_diraculator_values.m`` against
``quantized_matlab@aee70d12ddd13024a33ac8d29fafbd3245442c7e``.

Key-name note: several ``calc.thin_film`` outputs use snake_case
(``rate_nm_per_min``, ``L_nm``, ``thickness_nm``, ``k_series``, ``stress_MPa``,
...) where the MATLAB struct uses camelCase (``rateNmPerMin``, ``Lnm``,
``thicknessNm``, ``kSeries``, ``stressMPa``, ...). ``compare_calc`` matches
keys literally, so each test below remaps the frozen MATLAB keys to the
Python port's key names before comparing -- an intentional Python-side
naming convention, not a formula divergence.

``calc.thin_film.sauerbrey`` has no MATLAB counterpart (no
``+calc/+thinFilm/sauerbrey.m``, no DiraCulator card) -- a Python-only
extension, not golden-tested here.
"""

from __future__ import annotations

import math
from collections.abc import Callable
from typing import Any

import pytest
from numpy.testing import assert_allclose

from quantized.calc import thin_film


def _remap(g: dict[str, Any], key_map: dict[str, str]) -> dict[str, Any]:
    """Rename MATLAB-cased output keys to the Python port's key names."""
    out = dict(g["output"])
    for matlab_key, python_key in key_map.items():
        out[python_key] = out.pop(matlab_key)
    return out


@pytest.mark.golden
def test_deposition_rate_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_deposition_rate.json")
    result = thin_film.deposition_rate(1000.0, 60.0)
    expected = _remap(g, {"rateNmPerMin": "rate_nm_per_min"})
    compare_calc(result, expected)


@pytest.mark.golden
def test_diffusion_length_thermal_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_diffusion_length.json")
    result = thin_film.diffusion_length_thermal(1e-13, 3600.0)
    expected = _remap(g, {"Lnm": "L_nm", "Lum": "L_um"})
    compare_calc(result, expected)


@pytest.mark.golden
def test_dose_from_current_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_dose_from_current.json")
    result = thin_film.dose_from_current(1e-6, 60.0, 1.0)
    compare_calc(result, g["output"])


@pytest.mark.golden
def test_dose_to_concentration_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_dose_to_concentration.json")
    result = thin_film.dose_to_concentration(1e15, 50.0, 15.0)
    compare_calc(result, g["output"])


@pytest.mark.golden
def test_scherrer_grain_size_matches_matlab_gui_formula(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_scherrer.json")
    result = thin_film.scherrer_grain_size(0.5, 1.5406, 33.0)
    compare_calc(result, g["output"])


@pytest.mark.golden
def test_kiessig_thickness_basic_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_kiessig_basic.json")
    result = thin_film.kiessig_thickness(0.0628)
    expected = _remap(g, {"thicknessNm": "thickness_nm", "thicknessRaw": "thickness_raw"})
    compare_calc(result, expected)


@pytest.mark.golden
def test_kiessig_thickness_sld_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    """MATLAB's SLD branch. Documented departure: its 2pi/sqrt(dQ^2 - 4Qc^2) is
    not a refraction correction, so Python returns the uncorrected 2pi/dQ."""
    g = load_golden("calc_dira_thinfilm_kiessig_sld.json")
    result = thin_film.kiessig_thickness(0.050, sld=6.3e-6)
    raw = g["output"]["thicknessRaw"]
    assert_allclose(result["thickness"], raw, rtol=1e-9)
    assert_allclose(result["thickness_nm"], raw * 0.1, rtol=1e-9)
    assert math.isnan(result["Qc"])
    assert "No refraction correction" in result["note"]


@pytest.mark.golden
def test_multilayer_thermal_conductivity_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_multilayer_k.json")
    result = thin_film.multilayer_thermal_conductivity([10.0, 20.0, 10.0], [150.0, 10.0, 150.0])
    expected = _remap(
        g,
        {
            "kSeries": "k_series",
            "kParallel": "k_parallel",
            "totalThickness": "total_thickness",
            "nLayers": "n_layers",
        },
    )
    compare_calc(result, expected)


@pytest.mark.golden
def test_projected_range_python_snapshot(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    """Regression snapshot, not MATLAB parity: projectedRange.m has unit errors,
    so the Python code wrote this fixture. The independent reference is the
    from-scratch test below."""
    g = load_golden("calc_dira_thinfilm_projected_range.json")
    result = thin_film.projected_range("Ar", "Si", 100.0)
    compare_calc(result, g["output"])


@pytest.mark.golden
def test_projected_range_golden_agrees_with_independent_computation(
    load_golden: Callable[[str], dict[str, Any]],
) -> None:
    """Independent reference, computed here: Ziegler-Biersack-Littmark reduced
    energy with the Lindhard screening length, Kr-C nuclear stopping plus
    Lindhard-Scharff electronic stopping, midpoint-rule path length, then
    R/(1 + M2/(3 M1)). Also checked against the ~100 nm of the range tables."""
    out = load_golden("calc_dira_thinfilm_projected_range.json")["output"]
    z1, m1, z2, m2, rho, energy_ev = 18, 39.948, 14, 28.085, 2.329, 100e3
    zs = z1 ** (2 / 3) + z2 ** (2 / 3)
    screen_cm = 0.8854 * 0.529177e-8 / math.sqrt(zs)
    e2_ev_cm = 1.43996e-7
    density = rho * 6.02214076e23 / m2
    per_ev = screen_cm * m2 / (z1 * z2 * e2_ev_cm * (m1 + m2))  # reduced energy per eV
    s_unit = 4 * math.pi * screen_cm * z1 * z2 * e2_ev_cm * m1 / (m1 + m2)
    k_e = (0.0793 * z1 ** (2 / 3) * z2**0.5 * (m1 + m2) ** 1.5) / (m1**1.5 * m2**0.5 * zs**0.75)
    steps = 20000
    top = math.sqrt(energy_ev)  # E = u^2 removes the singularity at 0
    path_cm = 0.0
    for i in range(steps):
        u = (i + 0.5) * top / steps
        eps = per_ev * u * u
        s_n = 3.441 * math.sqrt(eps) * math.log(eps + 2.718)
        s_n /= 1 + 6.355 * math.sqrt(eps) + eps * (6.882 * math.sqrt(eps) - 1.708)
        path_cm += 2 * u / (density * s_unit * (s_n + k_e * math.sqrt(eps))) * top / steps
    rp_nm = path_cm / (1 + m2 / (3 * m1)) * 1e7
    assert out["Rp"] == pytest.approx(rp_nm, rel=2e-3)
    drp_nm = (2 / 3) * rp_nm * math.sqrt(m1 * m2) / (m1 + m2)
    assert out["deltaRp"] == pytest.approx(drp_nm, rel=2e-3)
    assert out["Rp"] == pytest.approx(100.0, rel=0.3)


@pytest.mark.golden
def test_sputter_rate_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_sputter_rate.json")
    result = thin_film.sputter_rate(2.0, 1.0, 10.5, 107.87)
    expected = _remap(g, {"rateNmPerMin": "rate_nm_per_min"})
    compare_calc(result, expected)


@pytest.mark.golden
def test_stoney_stress_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_stoney_stress.json")
    result = thin_film.stoney_stress(130e9, 0.28, 500e-6, 100e-9, 10.0)
    expected = _remap(g, {"stressMPa": "stress_MPa", "stressGPa": "stress_GPa"})
    compare_calc(result, expected)


@pytest.mark.golden
def test_thermal_mismatch_strain_matches_matlab(
    load_golden: Callable[[str], dict[str, Any]],
    compare_calc: Callable[..., None],
) -> None:
    g = load_golden("calc_dira_thinfilm_thermal_mismatch.json")
    result = thin_film.thermal_mismatch_strain(17e-6, 3e-6, -500.0, e=200e9, nu=0.28)
    expected = _remap(g, {"stressMPa": "stress_MPa"})
    # Documented departure: MATLAB's sign is inverted (golden kept as frozen).
    expected["strain"] *= -1
    expected["stress_MPa"] *= -1
    expected["description"] = "tensile"
    compare_calc(result, expected)
