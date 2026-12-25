"""Combine scans' footprint on a Q axis in nm⁻¹ (ORSO, canSAS): the angle needs Å⁻¹."""

from __future__ import annotations

import math

import numpy as np
import pytest

from quantized.calc.combine_scans import Options, ScanInput, combine

LAM = 1.5406  # Å
BEAM, SAMPLE = 0.1, 10.0  # mm
Q_A = np.array([0.01, 0.02, 0.03, 0.12])  # Å⁻¹


@pytest.mark.parametrize(
    ("unit", "per_angstrom"),
    [("Å⁻¹", 1.0), ("1/Ang", 1.0), ("nm⁻¹", 10.0), ("1/nm", 10.0), ("nm^-1", 10.0),
     ("1/nanometer", 10.0),
     ("nanometre^-1", 10.0), ("", 1.0), ("A-1", 1.0), ("Å^{-1}", 1.0), ("Ang^-1", 1.0),
     ("1/angstrom", 1.0), ("\u212b\u207b\u00b9", 1.0), ("inv_nm", 10.0), ("1 / nm", 10.0),
     ("[1/nm]", 10.0), ("1/nm.", 10.0), ("[1/Å]", 1.0), ("1/Ang.", 1.0)],
)
def test_footprint_uses_the_incidence_angle_whatever_the_q_unit(
    unit: str, per_angstrom: float
) -> None:
    y = np.full(Q_A.size, 1000.0)
    scan = ScanInput("s", Q_A * per_angstrom, y, x_unit=unit, y_unit="rate", err=y * 0.01)
    opt = Options(footprint=True, x_mode="q", wavelength=LAM, beam_width=BEAM,
                  sample_length=SAMPLE)
    out = combine([scan], [], opt)
    # by hand: theta = asin(Q lambda / 4 pi), illuminated fraction = L sin(theta) / w, at most 1
    frac = [min(1.0, SAMPLE * math.sin(math.asin(q * LAM / (4 * math.pi))) / BEAM) for q in Q_A]
    assert frac[2] < 1.0 == frac[3]  # both sides of the spill-over angle
    assert out["y"] == pytest.approx([1000.0 / f for f in frac], rel=1e-9)
    assert out["x"] == pytest.approx(Q_A * per_angstrom)  # x itself is not converted


@pytest.mark.parametrize("unit", ["1/µm", "um^-1", "m^-1", "deg", "Å⁻¹ (λ in nm)", "10^-2 Å^-1"])
def test_footprint_refuses_a_q_unit_it_does_not_know(unit: str) -> None:
    y = np.full(Q_A.size, 1000.0)
    scan = ScanInput("s", Q_A, y, x_unit=unit, y_unit="rate", err=y * 0.01)
    opt = Options(footprint=True, x_mode="q", wavelength=LAM, beam_width=BEAM,
                  sample_length=SAMPLE)
    with pytest.raises(ValueError, match="needs Q in"):
        combine([scan], [], opt)


def test_a_q_scan_that_states_no_unit_is_read_as_inverse_angstrom() -> None:
    y = np.full(Q_A.size, 1000.0)
    opt = Options(footprint=True, x_mode="q", wavelength=LAM, beam_width=BEAM,
                  sample_length=SAMPLE)
    out = combine([ScanInput("s", Q_A, y, y_unit="rate", err=y * 0.01)], [], opt)
    assert out["y"][0] == pytest.approx(
        1000.0 * BEAM / (SAMPLE * math.sin(math.asin(Q_A[0] * LAM / (4 * math.pi)))), rel=1e-9)
