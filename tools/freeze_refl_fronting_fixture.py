"""Freeze refl1d's reflectivity of stacks with a NON-ZERO incident (fronting) medium.

Q is measured in the incident medium: refl1d takes ``kz = Q/2`` and subtracts the fronting SLD
itself (``refl1d/lib/c/reflectivity.cc``: ``kz_sq = kz*kz + pi4*rho[next]``). The engines of
``calc`` did not until 2026-12-22 (they used the absolute SLD), which gave R = 0.09 for
Si / 300 A film / D2O at Q = 0.008, where it must be 1. This stores refl1d's sharp curves
(scalar, repeat blocks, the four spin cross sections) and its smeared curve for
``tests/golden/refl_fronting_refl1d.json``.

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_fronting_fixture.py \
        <refl1d checkout> tests/golden/refl_fronting_refl1d.json

Order of rows: the incident medium FIRST; positive kz enters at the first row of refl1d's
low-level calls (no reversing, no negative kz). SLDs in 1e-6 A^-2, absorption positive.
"""

from __future__ import annotations

import json
import subprocess
import sys

import numpy as np


def L(d, rho, irho=0.0, sig=0.0, m=0.0, ang=0.0):  # type: ignore[no-untyped-def]  # noqa: E741
    return (d, rho, irho, sig, m, ang)


Q = np.linspace(0.004, 0.2, 90)
SI, D2O = 2.07, 6.36
SCALAR = {
    "Si_film_D2O": [L(0, SI), L(300, 4.0, 0.0, 5), L(0, D2O, 0, 3)],
    "D2O_film_Si": [L(0, D2O), L(300, 4.0, 0.0, 5), L(0, SI, 0, 3)],
    "negative_front": [L(0, -1.9), L(250, 4.0, 0.0, 4), L(0, SI, 0, 3)],
    "Si_front_rough_absorbing": [L(0, SI, 0.02), L(120, 3.0, 0.1, 6), L(400, 6.0, 0.05, 8),
                                 L(0, 0.9, 0.01, 4)],
}
SPIN = {
    "Si_magnetic_film": [L(0, SI), L(300, 4.0, 0, 4, 1.5, 40), L(80, 3.0, 0, 3, -0.8, 130),
                         L(0, 0.5, 0, 3)],
    "D2O_magnetic_film": [L(0, D2O), L(250, 5.0, 0, 3, 2.0, 60), L(0, SI, 0, 3)],
    "negative_front_spin": [L(0, -1.9), L(250, 5.0, 0, 3, 2.0, 0), L(0, SI, 0, 3)],
}
REPEAT = {"Si_repeat": ([L(0, SI)], [L(60, 4.0, 0, 3), L(40, -1.0, 0, 3)], [L(0, 0.5, 0, 3)], 8)}
SMEARED = {"Si_film_D2O": 0.03}
NXI = 100_000


def main() -> None:
    import refl1d.sample.reflectivity as r

    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()

    def sharp(layers, q):  # type: ignore[no-untyped-def]
        a = np.array(layers, dtype=float)
        amp = r.reflectivity_amplitude(kz=q / 2, depth=a[:, 0], rho=a[:, 1], irho=a[:, 2],
                                       sigma=a[1:, 3])
        return np.abs(amp) ** 2

    cases = {}
    for name, lay in SCALAR.items():
        cases[name] = {"kind": "scalar", "layers": lay, "q": Q.tolist(),
                       "refl1d": sharp(lay, Q).tolist()}
        if name in SMEARED:
            frac = SMEARED[name]
            xi = np.linspace(1e-4, Q.max() * (1 + 8 * frac) + 0.01, NXI)
            cases[name].update(frac=frac, nxi=NXI, xi_min=1e-4,
                               xi_max=float(Q.max() * (1 + 8 * frac) + 0.01),
                               smeared=r.convolve(xi, sharp(lay, xi), Q, frac * Q).tolist())
    for name, lay in SPIN.items():
        a = np.array(lay, dtype=float)
        out = r.magnetic_amplitude(Q / 2, depth=a[:, 0], rho=a[:, 1], irho=a[:, 2], rhoM=a[:, 4],
                                   thetaM=270 + a[:, 5], sigma=a[1:, 3], Aguide=270, H=0)
        cases[name] = {"kind": "spin", "layers": lay, "q": Q.tolist(),
                       "refl1d": np.array([np.abs(x) ** 2 for x in out][::-1]).tolist()}
    for name, (inc, period, sub, n) in REPEAT.items():
        cases[name] = {"kind": "repeat", "layers": inc + period + sub, "period": len(period),
                       "count": n, "q": Q.tolist(),
                       "refl1d": sharp(inc + period * n + sub, Q).tolist()}
    doc = {"source": "refl1d reflectivity_amplitude / magnetic_amplitude, kz = Q/2, "
                     "incident medium first", "refl1d_commit": commit, "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
