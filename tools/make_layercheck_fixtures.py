"""Write the synthetic neutron data of the "Do I need this layer?" specs and pictures.

    uv run --frozen python tools/make_layercheck_fixtures.py frontend/e2e/fixtures

A 300 A nickel film (SLD 9.4e-6, roughness 5) on silicon (2.073e-6, roughness 3), with and without a
12 A oxide layer between them (SLD 3.0e-6, roughness 3): ``layercheck-oxide.refl`` and
``layercheck-none.refl``, and ``layercheck-thin.refl`` (5 A: the data can't tell).
160 points from Q = 0.008 to 0.2, dR = 3 % of R + 2e-7, dQ/Q = 2 %,
Gaussian noise from a fixed seed (chosen so that the usual answer shows: the 12 A layer is
"needed" on most seeds and the data without it say "not needed" on all of them; see
``SEEDS``). The truth is written into each file's header.
"""

from __future__ import annotations

import sys
from pathlib import Path

import numpy as np

from quantized.calc.refl_fit import model_curves

Q = np.linspace(0.008, 0.2, 160)
SEEDS = {"oxide": 3, "none": 3}
NI = {"thickness": 300.0, "sld": 9.4e-6, "roughness": 5.0}
SI = {"sld": 2.073e-6, "roughness": 3.0}
OXIDE = {"thickness": 12.0, "sld": 3.0e-6, "roughness": 3.0}


def model(oxide: float) -> list[dict[str, float | str]]:
    p: list[dict[str, float | str]] = [
        {"name": "L0.sld", "value": 0.0},
        {"name": "L1.thickness", "value": NI["thickness"]},
        {"name": "L1.sld", "value": NI["sld"]},
        {"name": "L1.roughness", "value": NI["roughness"]},
    ]
    if oxide > 0:
        p += [
            {"name": "L2.thickness", "value": oxide},
            {"name": "L2.sld", "value": OXIDE["sld"]},
            {"name": "L2.roughness", "value": OXIDE["roughness"]},
        ]
    n = 3 if oxide > 0 else 2
    return p + [{"name": f"L{n}.sld", "value": SI["sld"]},
                {"name": f"L{n}.roughness", "value": SI["roughness"]}]


def write(path: Path, oxide: float, seed: int) -> None:
    (r,) = model_curves(model(oxide), Q.tolist(), [None], resolution=0.02)
    rng = np.random.default_rng(seed)
    dr = 0.03 * r + 2e-7
    meas = r + rng.normal(0.0, 1.0, Q.size) * dr
    name = "layercheck_oxide" if oxide > 0 else "layercheck_none"
    head = [
        f'# "name": "{name}"',
        '# "polarization": ""',
        f'# "truth": {{"Ni": {NI["thickness"]}, "oxide": {oxide}, "seed": {seed}}}',
        '# "columns": ["Qz", "Intensity", "uncertainty", "resolution"]',
        '# "units": ["1/Ang", "arb. units", "arb. units", "1/Ang"]',
    ]
    body = [f"{q:.5e} {m:.5e} {d:.5e} {0.02 * q:.5e}" for q, m, d in zip(Q, meas, dr, strict=True)]
    path.write_text("\n".join(head + body) + "\n", encoding="utf-8", newline="\n")


def main(folder: str) -> None:
    out = Path(folder)
    write(out / "layercheck-oxide.refl", OXIDE["thickness"], SEEDS["oxide"])
    write(out / "layercheck-none.refl", 0.0, SEEDS["none"])
    write(out / "layercheck-thin.refl", 5.0, 3)  # 5 A, below what these data can see: "can't tell"


if __name__ == "__main__":
    main(sys.argv[1])
