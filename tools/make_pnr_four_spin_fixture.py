"""Write the synthetic four-channel polarised-neutron fixture of the workspace e2e.

    uv run --frozen python tools/make_pnr_four_spin_fixture.py \
        frontend/e2e/fixtures/pnr-four-spin.refl

A 260 A nickel film on silicon whose magnetisation lies 55 degrees from the guide field
(magnetic SLD 1.2e-6 A^-2), the four cross sections ++, +-, -+, -- from the spin matrix
engine, 4 % Gaussian noise from a fixed seed, dQ/Q = 1 %. The truth is written into the
file's header, so the e2e can check a fit against it.
"""

from __future__ import annotations

import sys

import numpy as np

from quantized.calc.refl_fit import model_curves

TRUTH = {"thickness": 260.0, "msld": 1.2e-6, "angle": 55.0}
SEED = 20261221
CHANNELS = ("+", "+-", "-+", "-")
NAMES = ("++", "+-", "-+", "--")


def main(path: str) -> None:
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": TRUTH["thickness"]},
        {"name": "L1.sld", "value": 9.408e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L1.msld", "value": TRUTH["msld"]},
        {"name": "L1.mangle", "value": TRUTH["angle"]},
        {"name": "L2.sld", "value": 2.073e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]
    q = np.geomspace(0.01, 0.2, 60)
    rng = np.random.default_rng(SEED)
    curves = model_curves(params, q.tolist(), list(CHANNELS), resolution=0.01)
    cols: list[np.ndarray] = [q]
    labels = ["Qz"]
    for name, r in zip(NAMES, curves, strict=True):
        dr = 0.04 * r + 1e-7
        cols += [r + rng.normal(0.0, 1.0, q.size) * dr, dr]
        labels += [f"R{name}", f"dR{name}"]
    cols.append(0.01 * q)
    labels.append("resolution")
    head = [
        '# "name": "e2e_pnr_four_spin"',
        '# "polarization": ""',
        f'# "truth": {{"thickness": {TRUTH["thickness"]}, "msld": {TRUTH["msld"]}, '
        f'"angle": {TRUTH["angle"]}}}',
        "# \"columns\": [" + ", ".join(f'"{c}"' for c in labels) + "]",
        "# \"units\": [" + ", ".join(['"1/Ang"'] + ['"arb. units"'] * 8 + ['"1/Ang"']) + "]",
    ]
    body = [" ".join(f"{c[i]:.5e}" for c in cols) for i in range(q.size)]
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(head + body) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
