"""Write the synthetic superlattice fixture of the workspace e2e (X-ray reflectivity).

    uv run --frozen python tools/make_superlattice_fixture.py \
        frontend/e2e/fixtures/xrr-superlattice.refl

Air / [Ni 33 A (sigma 3) + Ti 14 A (sigma 2)] x 20 / Si (sigma 3), the curve from the backend's own
repeat-block model (``calc.refl_fit.model_curves``), SLDs from the app's material table
(``calc.sld.refl_sld_presets``, never a copy), dQ/Q = 1 % smearing (the file's resolution
column), 5 % Gaussian noise from a fixed seed. The truth is written into the file's header so
the e2e can check a fit against it.
"""

from __future__ import annotations

import sys

import numpy as np

from quantized.calc.refl_fit import model_curves
from quantized.calc.sld import refl_sld_presets

TRUTH = {"ni": 33.0, "ti": 14.0, "count": 20, "ni_sigma": 3.0, "ti_sigma": 2.0, "si_sigma": 3.0}
SEED = 20261221


def main(path: str) -> None:
    presets = {p["name"]: p for p in refl_sld_presets()}
    sld = {n: float(p["sldX"]) for n, p in presets.items()}
    # The app's X-ray layers carry the table's absorption too, so the fixture must.
    isld = {n: float(p["sldImag"]) for n, p in presets.items()}
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": TRUTH["ni"]},
        {"name": "L1.sld", "value": sld["Nickel"]},
        {"name": "L1.isld", "value": isld["Nickel"]},
        {"name": "L1.roughness", "value": TRUTH["ni_sigma"]},
        {"name": "L2.thickness", "value": TRUTH["ti"]},
        {"name": "L2.sld", "value": sld["Titanium"]},
        {"name": "L2.isld", "value": isld["Titanium"]},
        {"name": "L2.roughness", "value": TRUTH["ti_sigma"]},
        {"name": "L3.sld", "value": sld["Silicon"]},
        {"name": "L3.isld", "value": isld["Silicon"]},
        {"name": "L3.roughness", "value": TRUTH["si_sigma"]},
    ]
    q = np.linspace(0.01, 0.28, 360)
    rng = np.random.default_rng(SEED)
    block = [{"first": 1, "last": 2, "count": TRUTH["count"]}]
    (r,) = model_curves(params, q.tolist(), [None], resolution=0.01, repeats=block)
    dr = 0.05 * r + 1e-8
    meas = r + rng.normal(0.0, 1.0, q.size) * dr
    head = [
        '# "name": "e2e_xrr_superlattice"',
        '# "polarization": ""',
        f'# "truth": {{"Ni": {TRUTH["ni"]}, "Ti": {TRUTH["ti"]}, "count": {TRUTH["count"]}}}',
        '# "columns": ["Qz", "Intensity", "uncertainty", "resolution"]',
        '# "units": ["1/Ang", "arb. units", "arb. units", "1/Ang"]',
    ]
    body = [f"{q[i]:.5e} {meas[i]:.5e} {dr[i]:.5e} {0.01 * q[i]:.5e}" for i in range(q.size)]
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(head + body) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
