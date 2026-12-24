"""Write the synthetic refl1d-style reflectivity file of the scale e2e (X-ray reflectivity).

    uv run --frozen python tools/make_refl1d_intensity_fixture.py \
        frontend/e2e/fixtures/refl1d-intensity-refl.dat

A refl1d ``*-refl.dat``: the header states the beam intensity the fit used (0.75), R is the
MEASURED curve (refl1d never divides it by the intensity) and ``theory`` is intensity * model.
The sample is the workspace's own starter stack (Air / Nickel 200 A sigma 5 / Silicon sigma 3), so
with the file's intensity as the scale the starting model matches the data to its noise, and with
a scale of 1 it is 25 % too high. 5 % Gaussian noise from a fixed seed; SLDs from the app's
material table (``calc.sld.refl_sld_presets``, never a copy).
"""

from __future__ import annotations

import sys

import numpy as np

from quantized.calc.refl_fit import model_curves
from quantized.calc.sld import refl_sld_presets

INTENSITY = 0.75
SEED = 20261222


def main(path: str) -> None:
    presets = {p["name"]: p for p in refl_sld_presets()}
    sld = {n: float(p["sldX"]) for n, p in presets.items()}
    # The app's X-ray layers carry the table's absorption too, so the fixture must.
    isld = {n: float(p["sldImag"]) for n, p in presets.items()}
    params = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": 200.0},
        {"name": "L1.sld", "value": sld["Nickel"]},
        {"name": "L1.isld", "value": isld["Nickel"]},
        {"name": "L1.roughness", "value": 5.0},
        {"name": "L2.sld", "value": sld["Silicon"]},
        {"name": "L2.isld", "value": isld["Silicon"]},
        {"name": "L2.roughness", "value": 3.0},
    ]
    q = np.linspace(0.01, 0.25, 240)
    dq = 0.01 * q
    (model,) = model_curves(params, q.tolist(), [None], resolution=0.01)
    theory = INTENSITY * model
    rng = np.random.default_rng(SEED)
    dr = 0.05 * theory
    meas = theory + rng.normal(0.0, 1.0, q.size) * dr
    head = [
        f"# intensity: {INTENSITY}",
        "# background: 0",
        "#           Q (1/A)             dQ (1/A)                    R                   dR"
        "               theory              fresnel",
    ]
    body = [
        f"{q[i]:.8e} {dq[i]:.8e} {meas[i]:.8e} {dr[i]:.8e} {theory[i]:.8e} {theory[i]:.8e}"
        for i in range(q.size)
    ]
    with open(path, "w", encoding="utf-8", newline="\n") as fh:
        fh.write("\n".join(head + body) + "\n")


if __name__ == "__main__":
    main(sys.argv[1])
