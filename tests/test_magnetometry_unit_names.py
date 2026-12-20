"""One canonicaliser for moment / magnetization units, checked against hand numbers."""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.calc.magnetometry_demag import demag_correct_field
from quantized.calc.magnetometry_normalization import normalize_mag_moment
from quantized.calc.magnetometry_unit_names import canonical_unit, is_known_unit
from quantized.calc.magnetometry_units import moment_factor


def _norm(
    unit_in: str, basis: str, unit_out: str, value: float = 1.0,
    geometry: str = "", **profile: object,
) -> dict[str, Any]:
    return normalize_mag_moment(
        [1.0], [value], from_field="Oe", to_field="Oe", from_moment=unit_in,
        basis=basis, to_moment=unit_out, profile=profile, geometry=geometry,
    )


@pytest.mark.parametrize(
    ("value", "unit_in", "emu"),
    [
        (5.0, "memu", 5e-3),  # 5 memu = 5e-3 emu
        (3000.0, "uemu", 3e-3),
        (3000.0, "µemu", 3e-3),
        (2e-6, "A m^2", 2e-3),  # 1 A·m² = 1e3 emu
        (2e-6, "Am2", 2e-3),
        (2e-6, "A*m^2", 2e-3),
        (7.0, "mA·m²", 7.0),  # 1 mA·m² = 1e-3 A·m² = 1 emu
        (7.0, "mAm2", 7.0),
        (1.0, "MA·m²", 1e9),  # mega: 1 MA·m² = 1e6 A·m² = 1e9 emu
        (1.0, "MAm2", 1e9),
        (4.0, "EMU", 4.0),
    ],
)
def test_a_raw_moment_in_any_spelling_converts_to_emu_with_the_right_factor(
    value: float, unit_in: str, emu: float
) -> None:
    out = _norm(unit_in, "none", "emu", value)
    assert out["y"][0] == pytest.approx(emu, rel=1e-12)
    assert out["y_unit"] == "emu"


def test_a_milli_and_a_mega_ampere_are_different_units() -> None:
    assert canonical_unit("mAm2") != canonical_unit("MAm2")
    assert not is_known_unit("ma m2")  # case matters: neither prefix, so not a unit
    assert not is_known_unit("ma/m")
    milli, mega = _norm("mAm2", "none", "emu")["y"][0], _norm("MAm2", "none", "emu")["y"][0]
    assert milli / mega == pytest.approx(1e-9)


def test_prefixed_raw_moments_normalize_like_emu() -> None:
    # 5 memu = 5e-3 emu over 0.002 g = 2.5 emu/g
    out = _norm("memu", "mass", "emu/g", 5.0, mass={"value": 2.0, "unit": "mg"})
    assert out["y"][0] == pytest.approx(2.5)
    # 3000 µemu = 3e-3 emu over 0.001 cm³ = 3 emu/cm³ = 3000 A/m
    vol = {"volume": {"value": 0.001, "unit": "cm³"}}
    got = _norm("µemu", "volume", "emu/cm³", 3000.0, geometry="volume", **vol)
    assert got["y"][0] == pytest.approx(3.0)
    got = _norm("uemu", "volume", "A/m", 3000.0, geometry="volume", **vol)
    assert got["y"][0] == pytest.approx(3000.0)


def test_an_unknown_unit_is_refused_as_unknown_never_as_already_normalized() -> None:
    with pytest.raises(ValueError, match='"cts" is not one this tool knows') as exc:
        _norm("cts", "mass", "emu/g", mass={"value": 1.0, "unit": "g"})
    assert "already normalized" not in str(exc.value)
    with pytest.raises(ValueError, match="already normalized"):  # a KNOWN one still says so
        _norm("emu/g", "mass", "emu/g", mass={"value": 1.0, "unit": "g"})
    with pytest.raises(ValueError, match="already normalized"):
        _norm("emu/cc", "mass", "emu/g", mass={"value": 1.0, "unit": "g"})


def test_a_spelling_of_the_same_normalized_unit_is_kept_as_is() -> None:
    out = _norm("emu/cm3", "none", "emu/cm³", 5.0)
    assert out["y"][0] == 5.0 and out["y_unit"] == "emu/cm³"


def test_legacy_convert_units_reads_the_spellings_too() -> None:
    assert moment_factor("memu", "emu", 0.0, 0.0)[0] == pytest.approx(1e-3)
    assert moment_factor("Am2", "emu", 0.0, 0.0)[0] == pytest.approx(1e3)
    assert moment_factor("emu/cm3", "emu/cm³", 0.0, 0.0) == (1.0, True, "")
    factor, ok, _ = moment_factor("uemu", "emu/cm³", 0.0, 0.001)  # 1e-6 emu over 1e-3 cm³
    assert ok and factor == pytest.approx(1e-3)


@pytest.mark.parametrize("unit", ["emu/cm³", "emu/cm3", "emu/cc", "emu cm-3", "emu/cm^3"])
def test_internal_field_reads_every_spelling_of_emu_per_cm3(unit: str) -> None:
    # Sphere N = 1/3, M = 900 emu/cm³ = 9e5 A/m: H_int = 3000 Oe - (4π/3)·900 Oe
    corrected, _ = demag_correct_field(
        [3000.0], [900.0], n_factor=1 / 3, field_unit="Oe", magnetization_unit=unit
    )
    assert corrected[0] == pytest.approx(3000.0 - 4 * np.pi / 3 * 900.0)


def test_internal_field_in_ampere_per_metre_prefixes() -> None:
    kwargs = {"n_factor": 1 / 3, "field_unit": "Oe"}
    ref, _ = demag_correct_field([3000.0], [900.0], magnetization_unit="emu/cm³", **kwargs)
    for unit, value in (("A/m", 9e5), ("kA/m", 900.0), ("MA/m", 0.9), ("mA/m", 9e8)):
        got, _ = demag_correct_field([3000.0], [value], magnetization_unit=unit, **kwargs)
        assert got[0] == pytest.approx(ref[0]), unit
    with pytest.raises(ValueError, match="volume-normalized"):
        demag_correct_field([1.0], [1.0], magnetization_unit="emu/g", **kwargs)


def test_routes_read_the_spellings(client: TestClient) -> None:
    r = client.post("/api/magnetometry/normalize", json={
        "x": [1.0], "y": [5.0], "from_field": "Oe", "to_field": "Oe", "from_moment": "memu",
        "basis": "none", "to_moment": "A·m²",
    })
    assert r.status_code == 200
    assert r.json()["y"][0] == pytest.approx(5e-6)  # 5 memu = 5e-3 emu = 5e-6 A·m²
    bad = client.post("/api/magnetometry/normalize", json={
        "x": [1.0], "y": [5.0], "from_field": "Oe", "to_field": "Oe", "from_moment": "cts",
        "basis": "mass", "to_moment": "emu/g", "profile": {"mass": {"value": 1.0, "unit": "g"}},
    })
    assert bad.status_code in (400, 422)
    assert "not one this tool knows" in bad.text
