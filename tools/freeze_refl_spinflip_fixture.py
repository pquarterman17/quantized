"""Freeze refl1d's four-cross-section reflectivity for ``tests/golden/refl_spinflip_refl1d.json``.

``calc/refl_spinflip.py`` (the 2x2 spin-matrix engine) is written from the physics;
refl1d is only the oracle. This script runs refl1d's own magnetic kernel on a set of
stacks and stores the stacks, their Q grids and refl1d's ++, +-, -+, -- reflectivities, with
the refl1d commit, so the test needs no refl1d.

Usage (refl1d is NOT a quantized dependency; give it its own environment with numpy,
scipy, numba, periodictable, bumps and orsopy, and put its checkout on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_spinflip_fixture.py \
        <refl1d checkout> tests/golden/refl_spinflip_refl1d.json

Conventions bridged here (verified by the test, which must keep passing):
* refl1d lists layers substrate first and a NEGATIVE kz means incident from the last
  layer, so the stack is passed reversed with kz = -Q/2 (as ``refl1d.experiment`` does);
* its SLDs are in 1e-6 A^-2, ``thetaM`` = 270 + our ``mangle`` (guide field angle 270, H = 0),
  results come back as (--, -+, +-, ++);
* a non-zero incident-medium SLD: Q is measured IN the incident medium and refl1d subtracts
  its SLD itself (``E0 = kz^2 + 4 pi rho[incident]``), so kz = Q/2 is passed as it is. (Until
  2026-12-22 this script passed ``sqrt(Q^2/4 - 4 pi sld0)`` and so froze the engine's old,
  wrong rule, kz_j^2 = Q^2/4 - 4 pi rho_j; the ``fronting_medium`` case was re-frozen.)
"""

from __future__ import annotations

import json
import subprocess
import sys
from typing import Any

import numpy as np

# Each layer: thickness A, sld, isld (positive = absorption), roughness above (A), all SLDs in
# 1e-6 A^-2 here and converted to A^-2 in the fixture; msld likewise; angle = mangle degrees.
SLD_SI = 2.07
CASES: dict[str, dict[str, Any]] = {}


def case(name: str, layers: list[tuple[float, ...]], q: np.ndarray, note: str) -> None:
    CASES[name] = {"layers": layers, "q": q, "note": note}


def L(d: float, sld: float, isld: float = 0.0, sig: float = 0.0, m: float = 0.0, ang: float = 0.0
      ) -> tuple[float, ...]:
    return (d, sld, isld, sig, m, ang)


Q_DATA = np.linspace(0.006, 0.25, 160)
Q_EDGE = np.concatenate([np.linspace(0.0005, 0.04, 140), np.linspace(0.04, 0.12, 30)[1:]])
AIR, SUB = L(0, 0.0), L(0, SLD_SI)

case("collinear_parallel", [AIR, L(300, 4.0, m=1.5, sig=0), L(80, 3.0, m=-0.8), SUB], Q_DATA,
     "angle 0 everywhere: must also equal the scalar engine")
case("collinear_antiparallel", [AIR, L(300, 4.0, m=1.5, ang=180), SUB], Q_DATA,
     "angle 180: ++ and -- swapped against the parallel film")
case("uniform_tilt_45", [AIR, L(400, 5.0, m=2.0, ang=45, sig=3), SUB], Q_DATA, "one film at 45 deg")
case("uniform_tilt_90", [AIR, L(400, 5.0, m=2.0, ang=90), SUB], Q_DATA,
     "one film at 90 deg: full spin flip")
case("two_angles",
     [AIR, L(250, 4.5, m=1.8, ang=30, sig=4), L(180, 3.2, m=1.1, ang=-100, sig=2), SUB], Q_DATA,
     "two magnetic layers, different angles, opposite signs")
case("spiral",
     [AIR] + [L(60, 4.0 + 0.1 * k, m=2.2, ang=30.0 * k, sig=1.5) for k in range(6)] + [SUB], Q_DATA,
     "six slabs, the magnetisation turning 30 deg a slab")
case("rough", [AIR, L(350, 4.0, m=1.5, ang=60, sig=12), L(90, 3.0, m=0.7, ang=20, sig=9),
               L(0, SLD_SI, sig=15)], Q_DATA, "large roughness at every interface")
case("absorbing", [AIR, L(1800, 3.8, isld=0.9, m=1.2, ang=70, sig=3), SUB], Q_DATA,
     "thick absorbing magnetic layer")
case("absorbing_stack",
     [AIR, L(120, 2.0, isld=0.05, sig=2), L(500, 6.0, isld=0.4, m=2.5, ang=35, sig=5),
      L(60, 4.0, isld=0.1, m=-1.0, ang=120, sig=3), SUB], Q_DATA,
     "absorbing non-magnetic cap over two magnetic layers")
case("critical_edge", [AIR, L(200, 6.0, m=3.0, ang=50, sig=2), SUB], Q_EDGE,
     "Q from far below to above the critical edges of film and substrate")
case("magnetic_substrate", [AIR, L(150, 4.0, m=1.0, ang=25), L(0, 5.0, m=2.0, ang=75)], Q_DATA,
     "the substrate is magnetic too")
case("fronting_medium", [L(0, SLD_SI), L(250, 4.0, m=1.5, ang=40, sig=3), L(0, 0.0, sig=2)],
     np.linspace(0.04, 0.3, 120), "silicon incident medium (back reflection), Q above its edge")
case("tiny_msld", [AIR, L(300, 4.0, m=1e-4, ang=45), SUB], Q_DATA, "almost non-magnetic")


def refl1d_cross_sections(layers: list[tuple[float, ...]], q: np.ndarray) -> np.ndarray:
    import refl1d.sample.reflectivity as r

    lay = np.array(layers, dtype=float)
    d, rho, irho, sig, m, ang = lay.T
    kz = -q / 2.0
    rev = lambda a: np.ascontiguousarray(a[::-1])  # noqa: E731
    out = r.magnetic_amplitude(
        kz, depth=rev(d), rho=rev(rho), irho=rev(irho), rhoM=rev(m), thetaM=rev(270.0 + ang),
        sigma=np.ascontiguousarray(sig[1:][::-1]), Aguide=270, H=0)
    return np.array([np.abs(a) ** 2 for a in out][::-1])  # ++, +-, -+, --


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    cases = {}
    for name, c in CASES.items():
        q = np.asarray(c["q"], dtype=float)
        lay = np.array(c["layers"], dtype=float)
        cases[name] = {
            "note": c["note"],
            "q": q.tolist(),
            # engine rows [d, sld, -isld, roughness] in A^-2, plus msld (A^-2) and mangle (deg)
            "rows": np.c_[lay[:, 0], lay[:, 1] * 1e-6, -lay[:, 2] * 1e-6, lay[:, 3]].tolist(),
            "msld": (lay[:, 4] * 1e-6).tolist(),
            "mangle": lay[:, 5].tolist(),
            "refl1d": refl1d_cross_sections(c["layers"], q).tolist(),
        }
    doc = {"source": "refl1d magnetic_amplitude (numba backend), Aguide=270, H=0",
           "refl1d_commit": commit, "order": ["++", "+-", "-+", "--"], "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
