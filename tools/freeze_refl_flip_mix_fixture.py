"""Freeze refl1d's mixed-domain and graded polarised reflectivity for
``tests/golden/refl_flip_mix_refl1d.json``.

``calc/refl_spin_model.py`` (two stacks, repeat blocks and graded slabs through the spin-matrix
engine) is written from the physics; refl1d is only the oracle. Each case is a model in
quantized's own terms (stacks of layers, repeat blocks, graded layers, a share) plus the four
cross sections refl1d computes for the SAME model through its public classes
(``MixedExperiment``, ``Slab``, ``Magnetism``, ``PolarizedNeutronProbe``), with the refl1d
commit, so the test needs no refl1d.

Usage (refl1d is NOT a quantized dependency; give it its own environment with numpy, scipy,
numba, periodictable, bumps, orsopy and matplotlib, and put its checkout on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_flip_mix_fixture.py \
        <refl1d checkout> tests/golden/refl_flip_mix_refl1d.json

Conventions bridged here: refl1d lists the substrate first and ``Slab.interface`` is the
roughness of the TOP of the slab (ours: the interface above the layer, the same thing);
``thetaM = 270 + mangle`` with the guide field at 270; results come back as (--, -+, +-, ++);
no resolution convolution (``resolution=False``: a convolution, even with a tiny sigma,
interpolates from refl1d's own Q grid and moves R by 1e-7 at a critical edge),
``interpolation=0`` (the analytic Nevot-Croce roughness in the kernel, not a stepped
profile). A repeat block is written out layer by layer, a graded layer
as its slabs: the oracle has no counterpart of either, they are what quantized claims to
equal. SLDs below are in 1e-6 A^-2 (the fixture stores A^-2).
"""

from __future__ import annotations

import json
import subprocess
import sys
import warnings
from typing import Any

import numpy as np

SI = 2.07
def lay(d: float, sld: float, isld: float = 0.0, sig: float = 0.0, m: float = 0.0,
        ang: float = 0.0) -> dict[str, float]:
    return {"d": d, "sld": sld, "isld": isld, "sig": sig, "m": m, "ang": ang}


AIR, SUB = lay(0, 0.0), lay(0, SI)
Q = np.linspace(0.008, 0.25, 140)
Q_EDGE = np.concatenate([np.linspace(0.0005, 0.04, 90), np.linspace(0.04, 0.12, 30)[1:]])
FILM = [AIR, lay(300, 4.0, sig=5, m=1.5, ang=30), SUB]
CASES: dict[str, dict[str, Any]] = {}


def case(name: str, note: str, a: list[dict[str, float]], b: list[dict[str, float]] | None,
         share: float, q: np.ndarray = Q, repeats_a: list[tuple[int, int, int]] = (),
         repeats_b: list[tuple[int, int, int]] = (), graded: list[dict[str, Any]] = ()) -> None:
    CASES[name] = {"note": note, "a": a, "b": b, "share": share, "q": q, "ra": list(repeats_a),
                   "rb": list(repeats_b), "graded": list(graded)}


case("same_layers_two_angles", "the same film, 30 and 100 degrees, share 0.35", FILM,
     [AIR, lay(300, 4.0, sig=5, m=1.5, ang=100), SUB], 0.35)
case("collinear_vs_perpendicular", "domain 1 along the field, domain 2 across it (the real "
     "YIG/Co model's shape), small share",
     [AIR, lay(120, 3.0, sig=4, m=-0.4, ang=0), lay(190, 2.2, isld=0.012, sig=9, m=3.9, ang=0),
      SUB],
     [AIR, lay(120, 3.0, sig=4, m=-0.5, ang=-90), lay(190, 2.2, isld=0.012, sig=9, m=3.5,
                                                         ang=-90), SUB], 0.12)
case("different_layers", "domain 2 has an extra non-magnetic cap and another film",
     [AIR, lay(250, 4.5, sig=4, m=1.8, ang=40), lay(60, 3.0, sig=2, m=0.7, ang=-120), SUB],
     [AIR, lay(40, 2.0, sig=3), lay(310, 5.0, sig=6, m=2.1, ang=75), SUB], 0.5)
case("absorbing_domains", "thick absorbing magnetic layer in each domain",
     [AIR, lay(1500, 3.8, isld=0.9, sig=3, m=1.2, ang=70), SUB],
     [AIR, lay(1500, 3.8, isld=0.9, sig=3, m=1.2, ang=-30), SUB], 0.4)
case("critical_edge", "Q from far below to above the critical edges, two angles",
     [AIR, lay(200, 6.0, sig=2, m=3.0, ang=50), SUB],
     [AIR, lay(200, 6.0, sig=2, m=3.0, ang=130), SUB], 0.3, Q_EDGE)
case("repeats_in_both", "a bilayer repeated 6 times in domain 1, 4 times in domain 2",
     [AIR, lay(40, 4.0, sig=3, m=1.5, ang=30), lay(30, 2.5, sig=3), SUB],
     [AIR, lay(35, 4.2, sig=2, m=1.0, ang=80), lay(25, 2.0, sig=2), lay(20, 5.0, sig=1), SUB],
     0.45, repeats_a=[(1, 2, 6)], repeats_b=[(1, 2, 4)])
case("repeat_in_one", "domain 1 a plain film, domain 2 a repeated bilayer",
     [AIR, lay(200, 4.0, sig=3, m=1.5, ang=20), SUB],
     [AIR, lay(40, 4.0, sig=3, m=1.5, ang=110), lay(30, 2.5, sig=3), SUB], 0.6,
     repeats_b=[(1, 2, 5)])
case("graded_tilted", "a graded film (linear knots, 12 slabs) tilted at 50 degrees",
     [AIR, lay(240, 0.0, sig=4, m=1.6, ang=50), SUB], None, 0.0,
     graded=[{"layer": 1, "knots": [3.0, 6.0], "slices": 12}])
case("graded_and_domains", "a graded film in domain 1 (3 knots, 8 slabs), a plain one in 2",
     [AIR, lay(160, 0.0, sig=3, m=1.2, ang=25), lay(80, 3.0, sig=2, m=0.5, ang=-40), SUB],
     [AIR, lay(160, 4.5, sig=3, m=1.2, ang=-70), lay(80, 3.0, sig=2, m=0.5, ang=-40), SUB],
     0.3, graded=[{"layer": 1, "knots": [3.0, 6.0, 4.0], "slices": 8}])


def graded_slabs(layer: dict[str, float], g: dict[str, Any]) -> list[dict[str, float]]:
    """The slabs of a graded layer: linear knots at even spacing, midpoint values."""
    k, n = np.asarray(g["knots"], dtype=float), int(g["slices"])
    mid = (np.arange(n) + 0.5) / n
    sld = np.interp(mid, np.linspace(0.0, 1.0, k.size), k)
    out = [{**layer, "d": layer["d"] / n, "sld": float(s), "sig": 0.0} for s in sld]
    out[0]["sig"] = layer["sig"]
    return out


def written_out(layers: list[dict[str, float]], repeats: list[tuple[int, int, int]],
                graded: list[dict[str, Any]]) -> list[dict[str, float]]:
    """The stack as refl1d sees it: graded layers as slabs, repeat blocks written out."""
    parts: list[list[dict[str, float]]] = []
    for i, ly in enumerate(layers):
        g = next((g for g in graded if g["layer"] == i), None)
        parts.append(graded_slabs(ly, g) if g else [dict(ly)])
    out: list[dict[str, float]] = []
    i = 0
    blocks = {first: (last, count) for first, last, count in repeats}
    while i < len(parts):
        if i in blocks:
            last, count = blocks[i]
            out += [dict(x) for _ in range(count) for p in parts[i:last + 1] for x in p]
            i = last + 1
        else:
            out += parts[i]
            i += 1
    return out


def refl1d_cross_sections(stacks: list[list[dict[str, float]]], share: float, q: np.ndarray
                          ) -> np.ndarray:
    from refl1d.experiment import MixedExperiment
    from refl1d.names import SLD, Magnetism, QProbe, Slab
    from refl1d.probe import PolarizedNeutronProbe

    def sample(layers: list[dict[str, float]]) -> Any:
        slabs = []
        for ly in reversed(layers):  # substrate first
            mag = (Magnetism(rhoM=ly["m"], thetaM=270.0 + ly["ang"]) if ly["m"] else None)
            slabs.append(Slab(SLD(rho=ly["sld"], irho=ly["isld"]), ly["d"], ly["sig"],
                              magnetism=mag))
        s = slabs[0]
        for sl in slabs[1:]:
            s = s | sl
        return s

    def probe() -> Any:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            xs = [QProbe(q, np.full_like(q, 1e-9), R=np.ones_like(q), dR=np.ones_like(q))
                  for _ in range(4)]
        return PolarizedNeutronProbe(xs, Aguide=270, H=0)

    samples = [sample(s) for s in stacks]
    if len(samples) == 1:
        samples = samples * 2
        ratio = [1.0, 0.0]
    else:
        ratio = [1.0 - share, share]
    exp = MixedExperiment(samples=samples, ratio=ratio, probe=probe(), interpolation=0)
    mm, mp, pm, pp = (np.asarray(r[1], dtype=float) for r in exp.reflectivity(resolution=False))
    return np.array([pp, pm, mp, mm])  # ++, +-, -+, --


def fixture_layers(layers: list[dict[str, float]]) -> dict[str, list[float]]:
    return {"thickness": [x["d"] for x in layers],
            "sld": [x["sld"] * 1e-6 for x in layers],
            "isld": [x.get("isld", 0.0) * 1e-6 for x in layers],
            "roughness": [x.get("sig", 0.0) for x in layers],
            "msld": [x.get("m", 0.0) * 1e-6 for x in layers],
            "mangle": [x.get("ang", 0.0) for x in layers]}


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    cases = {}
    for name, c in CASES.items():
        a = written_out(c["a"], c["ra"], c["graded"])
        stacks = [a] if c["b"] is None else [a, written_out(c["b"], c["rb"], [])]
        q = np.asarray(c["q"], dtype=float)
        cases[name] = {
            "note": c["note"], "share": c["share"], "q": q.tolist(),
            "a": fixture_layers(c["a"]), "b": None if c["b"] is None else fixture_layers(c["b"]),
            "repeats_a": [list(r) for r in c["ra"]], "repeats_b": [list(r) for r in c["rb"]],
            "graded": [{**g, "knots": [k * 1e-6 for k in g["knots"]]} for g in c["graded"]],
            "refl1d": refl1d_cross_sections(stacks, c["share"], q).tolist(),
        }
    doc = {"source": "refl1d MixedExperiment of Slab/Magnetism, PolarizedNeutronProbe, "
                     "Aguide=270, H=0, interpolation=0, no resolution",
           "refl1d_commit": commit, "order": ["++", "+-", "-+", "--"], "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
