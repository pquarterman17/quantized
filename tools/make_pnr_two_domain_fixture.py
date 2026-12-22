"""Write the synthetic two-domain, four-channel polarised-neutron fixture of the workspace e2e.

    uv run --frozen python tools/make_pnr_two_domain_fixture.py \
        frontend/e2e/fixtures/pnr-two-domain.refl

A 260 A nickel film on silicon with two magnetic domains of the same layers: 65 % of the area is
magnetised along the guide field (0 degrees, which flips no spin), 35 % has 0.7 of that moment at
60 degrees from the field (magnetic SLD 1.2e-6 A^-2 in the first domain). The four cross sections
++, +-, -+, -- come from the spin matrix engine as the share-weighted sum of the two stacks
(``calc.refl_domain.moment_domain`` builds the second one), with 4 % Gaussian noise from a fixed
seed and dQ/Q = 1 %. The truth is written into the file's header, so the e2e can check a fit
against it.
"""

from __future__ import annotations

import sys

import numpy as np

from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import model_curves

TRUTH = {"thickness": 260.0, "msld": 1.2e-6, "scale": 0.7, "angle2": 60.0, "share": 0.35}
SEED = 20261222
CHANNELS = ("+", "+-", "-+", "-")
NAMES = ("++", "+-", "-+", "--")


def main(path: str) -> None:
    first = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": TRUTH["thickness"]},
        {"name": "L1.sld", "value": 9.408e-6},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L1.msld", "value": TRUTH["msld"]},
        {"name": "L1.mangle", "value": 0.0},
        {"name": "L2.sld", "value": 2.073e-6},
        {"name": "L2.roughness", "value": 3.0},
    ]
    second = moment_domain(first, scale=TRUTH["scale"], angle=TRUTH["angle2"], share=TRUTH["share"])
    q = np.geomspace(0.01, 0.2, 60)
    rng = np.random.default_rng(SEED)
    curves = model_curves(first + second, q.tolist(), list(CHANNELS), resolution=0.01)
    cols: list[np.ndarray] = [q]
    labels = ["Qz"]
    for name, r in zip(NAMES, curves, strict=True):
        dr = 0.04 * r + 1e-7
        cols += [r + rng.normal(0.0, 1.0, q.size) * dr, dr]
        labels += [f"R{name}", f"dR{name}"]
    cols.append(0.01 * q)
    labels.append("resolution")
    head = [
        '# "name": "e2e_pnr_two_domain"',
        '# "polarization": ""',
        f'# "truth": {{"thickness": {TRUTH["thickness"]}, "msld": {TRUTH["msld"]}, '
        f'"scale": {TRUTH["scale"]}, "angle2": {TRUTH["angle2"]}, "share": {TRUTH["share"]}}}',
        "# \"columns\": [" + ", ".join(f'"{c}"' for c in labels) + "]",
        "# \"units\": [" + ", ".join(['"1/Ang"'] + ['"arb. units"'] * 8 + ['"1/Ang"']) + "]",
    ]
    body = [" ".join(f"{c[i]:.5e}" for c in cols) for i in range(q.size)]
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(head + body) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
