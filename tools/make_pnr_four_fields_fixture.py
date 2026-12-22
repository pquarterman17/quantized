"""Write the synthetic four-field polarised-neutron fixture of the workspace e2e.

    uv run --frozen python tools/make_pnr_four_fields_fixture.py \
        frontend/e2e/fixtures/pnr-four-fields.refl

One 200 A nickel film on silicon measured in FOUR applied fields: four data sets of two cross
sections each (++ and --), eight reflectivity columns in one file. The magnetic SLD of the film
follows the field, 1.4e-6, 1.1e-6, 0.6e-6 and 0.2e-6 A^-2 (a saturating magnet, from 1 T down to
5 mT). The curves come from the backend's own collinear model (``calc.refl_fit.model_curves``),
the nuclear SLDs from the app's material table (``calc.sld.refl_sld_presets``, never a copy), 4 %
Gaussian noise from a fixed seed, dQ/Q = 1 %. The truth is in the file's header; the fixture's
point is the plot: four colours, two marks each, never offset within a data set.
"""

from __future__ import annotations

import sys

import numpy as np

from quantized.calc.refl_fit import model_curves
from quantized.calc.sld import refl_sld_presets

FIELDS = (("1 T", 1.4e-6), ("300 mT", 1.1e-6), ("40 mT", 0.6e-6), ("5 mT", 0.2e-6))
THICKNESS = 200.0
SEED = 20261222


def main(path: str) -> None:
    sld = {p["name"]: float(p["sldN"]) for p in refl_sld_presets()}
    q = np.geomspace(0.01, 0.2, 70)
    rng = np.random.default_rng(SEED)
    cols: list[np.ndarray] = [q]
    labels = ["Qz"]
    for k, (_name, msld) in enumerate(FIELDS, start=1):
        params = [
            {"name": "L0.sld", "value": 0.0},
            {"name": "L1.thickness", "value": THICKNESS},
            {"name": "L1.sld", "value": sld["Nickel"]},
            {"name": "L1.roughness", "value": 5.0},
            {"name": "L1.msld", "value": msld},
            {"name": "L2.sld", "value": sld["Silicon"]},
            {"name": "L2.roughness", "value": 3.0},
        ]
        up, down = model_curves(params, q.tolist(), ["+", "-"], resolution=0.01)
        for name, r in (("++", up), ("--", down)):
            dr = 0.04 * r + 1e-7
            cols += [r + rng.normal(0.0, 1.0, q.size) * dr, dr]
            labels += [f"R{k}{name}", f"dR{k}{name}"]
    cols.append(0.01 * q)
    labels.append("resolution")
    truth = ", ".join(f'"{n}": {m}' for n, m in FIELDS)
    units = ['"1/Ang"'] + ['"arb. units"'] * (len(labels) - 2) + ['"1/Ang"']
    head = [
        '# "name": "e2e_pnr_four_fields"',
        '# "polarization": ""',
        f'# "truth": {{"thickness": {THICKNESS}, "msld": {{{truth}}}}}',
        "# \"columns\": [" + ", ".join(f'"{c}"' for c in labels) + "]",
        "# \"units\": [" + ", ".join(units) + "]",
    ]
    body = [" ".join(f"{c[i]:.5e}" for c in cols) for i in range(q.size)]
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(head + body) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
