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
     ("nanometre^-1", 10.0)],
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
