"""Freeze refl1d's four-field, two-domain polarised reflectivity for
``tests/golden/refl_mixture_sets_refl1d.json``.

One invented film measured at four applied fields. Every data set has two magnetic domains that
do not interfere (refl1d's ``MixedExperiment`` with ``ratio = [1 - f, f]``): the first along the
guide field, the second at an angle of its own. What is shared and what is separate is the point
of the case (``calc/refl_mixture.py``, a second stack together with several data sets):

* nuclear values (thickness, SLD, roughness) and the dead layers of the first stack: shared by
  all four data sets;
* the second stack's film-B thickness: its own (70 A), shared by all four;
* each data set's share ``f`` and the second domain's angle: separate;
* the second domain's film-A moment: grouped, one value for fields 1-2, another for fields 3-4;
* the first domain's moments: one per field.

Usage (refl1d is NOT a quantized dependency; give it its own environment and put its checkout
on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_mixture_sets_fixture.py \
        <refl1d checkout> tests/golden/refl_mixture_sets_refl1d.json

Conventions as in ``freeze_refl_dead_fixture.py``.
"""

from __future__ import annotations

import json
import subprocess
import sys
import warnings
from typing import Any

import numpy as np

SI = 2.07
Q = np.linspace(0.008, 0.2, 90)

# per field: (m_A first domain, m_B first domain), (m_A second domain, m_B second), share, angle
FIELDS = [
    {"m1": (1.9, 0.6), "m2": (1.2, 0.5), "share": 0.15, "angle": 35.0},
    {"m1": (2.1, 0.7), "m2": (1.2, 0.5), "share": 0.25, "angle": 60.0},
    {"m1": (2.2, 0.8), "m2": (1.6, 0.5), "share": 0.30, "angle": 75.0},
    {"m1": (2.3, 0.8), "m2": (1.6, 0.5), "share": 0.45, "angle": 90.0},
]


def stack(m: tuple[float, float], angle: float, d_b: float, dead: bool) -> list[dict[str, float]]:
    """Surface to substrate. Film A 220 A (SLD 5.0, interface 4), film B (SLD 3.0, interface 3),
    substrate Si. The first domain's film A has dead layers (12 A below, 8 A above)."""
    return [
        {"d": 0, "sld": 0.0, "sig": 0, "m": 0.0, "ang": 0.0, "da": 0, "db": 0},
        {"d": 220, "sld": 5.0, "sig": 4, "m": m[0], "ang": angle, "da": 8 if dead else 0,
         "db": 12 if dead else 0},
        {"d": d_b, "sld": 3.0, "sig": 3, "m": m[1], "ang": angle, "da": 0, "db": 0},
        {"d": 0, "sld": SI, "sig": 3, "m": 0.0, "ang": 0.0, "da": 0, "db": 0},
    ]


def refl1d_cross_sections(first: list[dict[str, float]], second: list[dict[str, float]],
                          share: float, q: np.ndarray) -> np.ndarray:
    from refl1d.experiment import MixedExperiment
    from refl1d.names import SLD, Magnetism, QProbe, Slab
    from refl1d.probe import PolarizedNeutronProbe

    def sample(layers: list[dict[str, float]]) -> Any:
        slabs = []
        for ly in reversed(layers):
            mag = (Magnetism(rhoM=ly["m"], thetaM=270.0 + ly["ang"], dead_below=ly["db"],
                             dead_above=ly["da"]) if ly["m"] else None)
            slabs.append(Slab(SLD(rho=ly["sld"], irho=0.0), ly["d"], ly["sig"], magnetism=mag))
        s = slabs[0]
        for sl in slabs[1:]:
            s = s | sl
        return s

    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        xs = [QProbe(q, np.full_like(q, 1e-9), R=np.ones_like(q), dR=np.ones_like(q))
              for _ in range(4)]
    probe = PolarizedNeutronProbe(xs, Aguide=270, H=0)
    exp = MixedExperiment(samples=[sample(first), sample(second)], ratio=[1.0 - share, share],
                          probe=probe, interpolation=0)
    mm, mp, pm, pp = (np.asarray(r[1], dtype=float) for r in exp.reflectivity(resolution=False))
    return np.array([pp, pm, mp, mm])  # ++, +-, -+, --


def fixture_layers(layers: list[dict[str, float]]) -> dict[str, list[float]]:
    return {"thickness": [x["d"] for x in layers], "sld": [x["sld"] * 1e-6 for x in layers],
            "roughness": [x["sig"] for x in layers], "msld": [x["m"] * 1e-6 for x in layers],
            "mangle": [x["ang"] for x in layers], "dead_above": [x["da"] for x in layers],
            "dead_below": [x["db"] for x in layers]}


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    sets = []
    for f in FIELDS:
        first = stack(f["m1"], 0.0, 60.0, dead=True)
        second = stack(f["m2"], f["angle"], 70.0, dead=False)
        sets.append({"share": f["share"], "first": fixture_layers(first),
                     "second": fixture_layers(second),
                     "refl1d": refl1d_cross_sections(first, second, f["share"], Q).tolist()})
    doc = {"source": "refl1d MixedExperiment of Slab/Magnetism, PolarizedNeutronProbe, "
                     "Aguide=270, H=0, interpolation=0, no resolution; four fields",
           "refl1d_commit": commit, "order": ["++", "+-", "-+", "--"], "q": Q.tolist(),
           "sets": sets}
    with open(dest, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(doc, fh, separators=(",", ":"))
    print(f"{len(sets)} sets, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
