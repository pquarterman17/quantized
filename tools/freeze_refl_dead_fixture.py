"""Freeze refl1d's polarised reflectivity of magnetic layers with DEAD layers for
``tests/golden/refl_dead_refl1d.json``.

A dead layer (``Magnetism(dead_below=, dead_above=)``) is a thickness at the lower (substrate
side) and upper (surface side) end of a magnetic layer where the nuclear SLD is the layer's and
the magnetic SLD is zero (``calc/refl_dead.py`` writes it as extra rows). The oracle is refl1d's
own ``Slab`` / ``Magnetism`` / ``PolarizedNeutronProbe`` through ``Experiment``; each case is a
stack in quantized's terms plus the four cross sections refl1d gives for the same stack.

Usage (refl1d is NOT a quantized dependency; give it its own environment and put its checkout
on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_dead_fixture.py \
        <refl1d checkout> tests/golden/refl_dead_refl1d.json

Conventions as in ``freeze_refl_flip_mix_fixture.py``: substrate first, ``Slab.interface`` the
roughness of the top of the slab, ``thetaM = 270 + mangle``, results (--, -+, +-, ++),
``interpolation=0`` (the analytic Nevot-Croce roughness in the kernel), no resolution.
"""

from __future__ import annotations

import json
import subprocess
import sys
import warnings
from typing import Any

import numpy as np

SI = 2.07
Q = np.linspace(0.008, 0.25, 140)
Q_EDGE = np.concatenate([np.linspace(0.0005, 0.04, 90), np.linspace(0.04, 0.12, 30)[1:]])


def lay(d: float, sld: float, isld: float = 0.0, sig: float = 0.0, m: float = 0.0,
        ang: float = 0.0, da: float = 0.0, db: float = 0.0) -> dict[str, float]:
    return {"d": d, "sld": sld, "isld": isld, "sig": sig, "m": m, "ang": ang, "da": da, "db": db}


AIR, SUB = lay(0, 0.0), lay(0, SI, sig=3)
CASES: dict[str, dict[str, Any]] = {
    "above_and_below": {"note": "one collinear film, 20 A dead at the top, 30 A at the bottom",
                        "layers": [AIR, lay(300, 4.0, sig=5, m=1.5, da=20, db=30), SUB], "q": Q},
    "only_below": {"note": "dead layer on the substrate side only",
                   "layers": [AIR, lay(250, 4.0, sig=6, m=2.0, db=40), SUB], "q": Q},
    "only_above": {"note": "dead layer on the surface side only",
                   "layers": [AIR, lay(250, 4.0, sig=6, m=2.0, da=40), SUB], "q": Q},
    "two_layers": {"note": "the YIG/Co shape: two magnetic layers, absorbing, rough, both dead",
                   "layers": [AIR, lay(120, 3.0, sig=4, m=-0.4, db=15),
                              lay(190, 2.2, isld=0.012, sig=9, m=3.9, da=25, db=10), SUB],
                   "q": Q},
    "spin_flip": {"note": "tilted film with dead layers: all four cross sections",
                  "layers": [AIR, lay(280, 4.5, sig=4, m=2.0, ang=60, da=30, db=20), SUB], "q": Q},
    "spin_flip_two": {"note": "two tilted layers, different angles, dead layers",
                      "layers": [AIR, lay(150, 3.5, sig=3, m=1.2, ang=30, da=10),
                                 lay(220, 5.0, sig=5, m=2.2, ang=-100, db=35), SUB], "q": Q},
    "zero_dead": {"note": "dead layers of 0 A (declared): the same stack as without",
                  "layers": [AIR, lay(300, 4.0, sig=5, m=1.5, ang=40, da=0, db=0), SUB], "q": Q},
    "edge": {"note": "Q from far below to above the critical edges, thin dead layers",
             "layers": [AIR, lay(200, 6.0, sig=2, m=3.0, ang=50, da=8, db=12), SUB],
             "q": Q_EDGE},
    "nearly_all_dead": {"note": "dead layers take all but 6 A of the layer",
                        "layers": [AIR, lay(200, 4.0, sig=3, m=2.5, ang=70, da=100, db=94), SUB],
                        "q": Q},
}


def refl1d_cross_sections(layers: list[dict[str, float]], q: np.ndarray) -> np.ndarray:
    from refl1d.experiment import Experiment
    from refl1d.names import SLD, Magnetism, QProbe, Slab
    from refl1d.probe import PolarizedNeutronProbe

    slabs = []
    for ly in reversed(layers):  # substrate first
        mag = None
        if ly["m"]:
            mag = Magnetism(rhoM=ly["m"], thetaM=270.0 + ly["ang"], dead_below=ly["db"],
                            dead_above=ly["da"])
        slabs.append(Slab(SLD(rho=ly["sld"], irho=ly["isld"]), ly["d"], ly["sig"], magnetism=mag))
    s = slabs[0]
    for sl in slabs[1:]:
        s = s | sl
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        xs = [QProbe(q, np.full_like(q, 1e-9), R=np.ones_like(q), dR=np.ones_like(q))
              for _ in range(4)]
    probe = PolarizedNeutronProbe(xs, Aguide=270, H=0)
    exp = Experiment(sample=s, probe=probe, interpolation=0)
    mm, mp, pm, pp = (np.asarray(r[1], dtype=float) for r in exp.reflectivity(resolution=False))
    return np.array([pp, pm, mp, mm])  # ++, +-, -+, --


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    cases = {}
    for name, c in CASES.items():
        q = np.asarray(c["q"], dtype=float)
        ly = c["layers"]
        cases[name] = {
            "note": c["note"], "q": q.tolist(),
            "layers": {"thickness": [x["d"] for x in ly], "sld": [x["sld"] * 1e-6 for x in ly],
                       "isld": [x["isld"] * 1e-6 for x in ly], "roughness": [x["sig"] for x in ly],
                       "msld": [x["m"] * 1e-6 for x in ly], "mangle": [x["ang"] for x in ly],
                       "dead_above": [x["da"] for x in ly], "dead_below": [x["db"] for x in ly]},
            "refl1d": refl1d_cross_sections(ly, q).tolist(),
        }
    doc = {"source": "refl1d Experiment of Slab/Magnetism(dead_below, dead_above), "
                     "PolarizedNeutronProbe, Aguide=270, H=0, interpolation=0, no resolution",
           "refl1d_commit": commit, "order": ["++", "+-", "-+", "--"], "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
