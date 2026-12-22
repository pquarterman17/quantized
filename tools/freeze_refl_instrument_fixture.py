"""Freeze refl1d's angle offset and sample broadening for
``tests/golden/refl_instrument_refl1d.json``.

``calc/refl_instrument.py`` writes the two definitions from refl1d's documented probe
(``theta_offset`` shifts the angle of every point, ``sample_broadening`` widens its angular
divergence); refl1d is only the oracle. Every case is an invented film measured at invented
angles, with the numbers that went in (angles, divergence, wavelength, dispersion, the
resolution refl1d derived from them, the offset and broadening) and the reflectivity refl1d
returns for the same model through its public classes (``NeutronProbe``,
``PolarizedNeutronProbe``, ``Experiment``, ``Magnetism``), with the refl1d commit, so the test
needs no refl1d.

Usage (refl1d is NOT a quantized dependency; give it its own environment and put its checkout
on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_instrument_fixture.py \
        <refl1d checkout> tests/golden/refl_instrument_refl1d.json

SLDs here are in 1e-6 A^-2 (the fixture stores A^-2). refl1d lists the substrate first.
"""

from __future__ import annotations

import json
import subprocess
import sys
import warnings
from typing import Any

import numpy as np

L = 4.75
T = np.linspace(0.35, 3.0, 45)
DT = 0.02  # FWHM angular divergence, degrees
DL_OVER_L = 0.01
SI = 2.07
FILM = {"d": 300.0, "sld": 4.0, "isld": 0.1, "sig": 5.0, "sub_sig": 3.0}
CASES: dict[str, dict[str, Any]] = {}


def case(name: str, note: str, sets: list[dict[str, Any]]) -> None:
    CASES[name] = {"note": note, "film": FILM, "sets": sets}


case("offset_positive", "angle offset +0.05 degrees",
     [{"offset": 0.05, "broadening": 0.0, "m": 0.0}])
case("offset_negative", "angle offset -0.03 degrees",
     [{"offset": -0.03, "broadening": 0.0, "m": 0.0}])
case("broadening", "sample broadening 0.03 degrees FWHM",
     [{"offset": 0.0, "broadening": 0.03, "m": 0.0}])
case("both", "offset 0.04 and broadening 0.02", [{"offset": 0.04, "broadening": 0.02, "m": 0.0}])
case("two_sets_polarised", "one magnetic film in two fields: moment 1.5 and 0.9, the second set "
     "0.04 degrees off and 0.02 broadened", [
         {"offset": 0.0, "broadening": 0.0, "m": 1.5},
         {"offset": 0.04, "broadening": 0.02, "m": 0.9}])


def run(name: str, c: dict[str, Any]) -> dict[str, Any]:
    from refl1d.names import SLD, Experiment, Magnetism, NeutronProbe, PolarizedNeutronProbe

    out = []
    for s in c["sets"]:
        f = c["film"]
        def probe(s: dict[str, Any] = s) -> Any:
            p = NeutronProbe(T=T, dT=DT, L=L, dL=DL_OVER_L * L)
            p.theta_offset.value = s["offset"]
            p.sample_broadening.value = s["broadening"]
            return p
        film = SLD("film", rho=f["sld"], irho=f["isld"])
        sub = SLD("sub", rho=SI)
        if s["m"]:
            pp = PolarizedNeutronProbe([probe(), None, None, probe()], Aguide=270)
            sample = sub(0, f["sub_sig"]) | film(f["d"], f["sig"], magnetism=Magnetism(
                rhoM=s["m"], thetaM=270)) | SLD("air", rho=0)(0, 0)
            exp = Experiment(sample=sample, probe=pp)
            (_qm, rm), _, _, (_qp, rp) = exp.reflectivity()
            r = {"--": rm, "++": rp}
            first = pp.xs[0]
        else:
            p = probe()
            sample = sub(0, f["sub_sig"]) | film(f["d"], f["sig"]) | SLD("air", rho=0)(0, 0)
            exp = Experiment(sample=sample, probe=p)
            _q, rr = exp.reflectivity()
            r = {"": rr}
            first = p
        out.append({**s, "q": first.Qo.tolist(), "dq": first.dQo.tolist(),
                    "wavelength": L, "divergence": DT,
                    "r": {k: np.asarray(v).tolist() for k, v in r.items()}})
    return {"note": c["note"], "film": c["film"], "sets": out}


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.check_output(["git", "-C", checkout, "rev-parse", "HEAD"],
                                     text=True).strip()
    warnings.simplefilter("ignore")
    doc = {"source": "refl1d NeutronProbe/PolarizedNeutronProbe with theta_offset and "
                     "sample_broadening, resolution=True, Aguide=270",
           "refl1d_commit": commit, "cases": {n: run(n, c) for n, c in CASES.items()}}
    with open(dest, "w", encoding="utf8") as fh:
        json.dump(doc, fh)


if __name__ == "__main__":
    main()
