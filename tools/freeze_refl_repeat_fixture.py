"""Freeze refl1d's reflectivity of repeated stacks for ``tests/golden/refl_repeat_refl1d.json``.

``calc/refl_repeat.py`` and ``calc/refl_period.py`` (repeat blocks, a stack written once and
repeated ``count`` times) are written from the physics; refl1d is only the oracle, and the
point is to run refl1d's OWN ``Repeat`` layer (not our expansion of it) through its own
``Experiment``. The fixture stores each stack, its Q grid and refl1d's curve(s) with the refl1d
commit, so the test needs no refl1d.

Usage (refl1d is NOT a quantized dependency; give it its own environment with numpy, scipy,
numba, periodictable, bumps, orsopy and matplotlib, and put its checkout on PYTHONPATH):

    PYTHONPATH=<refl1d checkout> python tools/freeze_refl_repeat_fixture.py \
        <refl1d checkout> tests/golden/refl_repeat_refl1d.json

Conventions bridged here (the test keeps them honest):
* layers are written top to bottom as in quantized (incident medium first); refl1d lists them
  substrate first, so the list is reversed, and a block's rows are reversed with it;
* refl1d's ``Slab.interface`` is the roughness of the TOP of the slab: quantized's ``roughness``
  of the same layer ("the interface above it"). ``Repeat(stack, n, interface=x)`` replaces the
  top interface of the block's topmost slab: quantized's ``repeat{k}.top_roughness``; refl1d's
  default (the stack's topmost interface) is quantized's default;
* SLDs are in 1e-6 A^-2 here (refl1d's units) and converted in the fixture; ``isld`` is positive
  for absorption in both; polarised cases use ``thetaM`` = 270 + mangle with the guide at 270.
"""

from __future__ import annotations

import json
import subprocess
import sys
from typing import Any

import numpy as np

CASES: dict[str, dict[str, Any]] = {}
SI = 2.07


def L(d: float, sld: float, isld: float = 0.0, sig: float = 0.0, m: float = 0.0, ang: float = 0.0
      ) -> list[float]:
    return [d, sld, isld, sig, m, ang]


def case(name: str, rows: list[list[float]], blocks: list[tuple[Any, ...]], q: np.ndarray,
         note: str, probe: str = "neutron") -> None:
    CASES[name] = {"rows": rows, "blocks": blocks, "q": q, "note": note, "probe": probe}


Q = np.linspace(0.006, 0.30, 220)
AIR = L(0, 0.0)
NI, TI, AU = (9.4, 0.0), (-1.95, 0.0), (4.5, 0.0)

case("bilayer_x10", [AIR, L(30, 9.4, sig=3), L(15, -1.95, sig=2), L(0, SI, sig=3)],
     [(1, 2, 10, None)], Q, "Ni/Ti x 10 on Si, neutron")
case("bilayer_x50", [AIR, L(30, 9.4, sig=3), L(15, -1.95, sig=2), L(0, SI, sig=3)],
     [(1, 2, 50, None)], Q, "the same x 50")
case("trilayer_x20", [AIR, L(25, 9.4, sig=2.5), L(12, 3.0, sig=2), L(18, -1.95, sig=3),
                      L(0, SI, sig=3)], [(1, 3, 20, None)], Q, "three layers a period, x 20")
case("cap_and_buffer", [AIR, L(40, 4.5, sig=4), L(30, 9.4, sig=3), L(15, -1.95, sig=2),
                        L(60, 3.0, sig=5), L(0, SI, sig=3)], [(2, 3, 15, None)], Q,
     "a cap above and a buffer below a bilayer x 15")
case("two_blocks", [AIR, L(30, 9.4, sig=3), L(15, -1.95, sig=2), L(80, 4.5, sig=4),
                    L(22, 6.0, sig=2), L(18, 1.0, sig=3), L(0, SI, sig=3)],
     [(1, 2, 8, None), (4, 5, 12, None)], Q, "two blocks with a spacer between")
case("rough", [AIR, L(30, 9.4, sig=8), L(15, -1.95, sig=6), L(0, SI, sig=7)],
     [(1, 2, 12, None)], Q, "rough interfaces")
case("top_roughness", [AIR, L(30, 9.4, sig=3), L(15, -1.95, sig=2), L(0, SI, sig=3)],
     [(1, 2, 10, 9.0)], Q, "a separate roughness (9) at the top of the block")
case("top_roughness_cap", [AIR, L(40, 4.5, sig=4), L(30, 9.4, sig=3), L(15, -1.95, sig=2),
                           L(0, SI, sig=3)], [(2, 3, 10, 0.5)], Q,
     "a smooth top (0.5) under a rough cap")
case("absorbing_xray", [AIR, L(20, 116.6, isld=10.7, sig=3), L(30, 20.1, isld=0.46, sig=3),
                        L(0, 20.1, isld=0.46, sig=3)], [(1, 2, 30, None)],
     np.linspace(0.02, 0.6, 260), "W/Si x 30, Cu K-alpha SLDs with absorption", "xray")
case("thick_absorbing", [AIR, L(200, 6.0, isld=0.8, sig=4), L(100, 2.0, isld=0.3, sig=3),
                         L(0, SI, sig=3)], [(1, 2, 60, None)], Q,
     "an absorbing block 18 000 A thick: the later periods are barely seen")
case("xray_bilayer", [AIR, L(35, 56.0, isld=2.0, sig=2), L(25, 30.0, isld=0.3, sig=2),
                      L(0, 20.1, isld=0.46, sig=2.5)], [(1, 2, 20, None)],
     np.linspace(0.02, 0.5, 240), "x-ray bilayer x 20", "xray")
MAG = [AIR, L(30, 8.0, sig=3, m=2.0), L(15, -1.0, sig=2), L(0, SI, sig=3)]
case("magnetic_bilayer", MAG, [(1, 2, 10, None)], Q,
     "ferromagnetic layer in a bilayer x 10: ++ and --", "pnr")
case("magnetic_afm", [AIR, L(30, 8.0, sig=3, m=2.0), L(15, -1.0, sig=2),
                      L(30, 8.0, sig=3, m=2.0, ang=180), L(15, -1.0, sig=2), L(0, SI, sig=3)],
     [(1, 4, 6, None)], Q, "antiparallel magnetic layers inside the period, x 6", "pnr")
case("magnetic_tilted", [AIR, L(30, 8.0, sig=3, m=2.0, ang=60), L(15, -1.0, sig=2),
                         L(30, 8.0, sig=3, m=2.0, ang=-60), L(15, -1.0, sig=2), L(0, SI, sig=3)],
     [(1, 4, 5, None)], Q, "layers magnetised at +-60 degrees, x 5: all four cross sections",
     "pnr")


def refl1d_curves(c: dict[str, Any]) -> dict[str, list[float]]:
    from refl1d.names import SLD, Experiment, QProbe, Slab
    from refl1d.probe import PolarizedQProbe
    from refl1d.sample.layers import Repeat, Stack
    from refl1d.sample.magnetism import Magnetism

    rows, q = c["rows"], np.asarray(c["q"], dtype=float)
    n = len(rows)
    blocks = {b[0]: b for b in c["blocks"]}
    polar = c["probe"] == "pnr"

    def slab(i: int) -> Any:
        d, sld, isld, sig, m, ang = rows[i]
        mag = Magnetism(rhoM=m, thetaM=270.0 + ang) if (polar and m) else None
        return Slab(SLD(f"m{i}", rho=sld, irho=isld), d, sig, magnetism=mag)

    items: list[Any] = []  # top to bottom
    i = 1
    while i < n - 1:
        if i in blocks:
            first, last, count, top = blocks[i]
            st = Stack()
            for k in range(last, first - 1, -1):  # bottom to top within the stack
                st = st | slab(k) if len(st) else Stack([slab(k)])
            items.append(Repeat(st, count) if top is None else Repeat(st, count, interface=top))
            i = last + 1
        else:
            items.append(slab(i))
            i += 1
    stack = None
    for it in [slab(n - 1), *items[::-1], slab(0)]:  # substrate ... incident, bottom to top
        stack = it if stack is None else stack | it

    def curves(probe: Any) -> Any:
        return Experiment(sample=stack, probe=probe).reflectivity()

    if not polar:
        return {"R": np.asarray(curves(QProbe(q, np.zeros_like(q), intensity=1, background=0))[1]
                                ).tolist()}
    probes = [QProbe(q, np.zeros_like(q), intensity=1, background=0) for _ in range(4)]
    for p, name in zip(probes, ("mm", "mp", "pm", "pp"), strict=True):
        p.name = name
    pq = PolarizedQProbe(xs=probes, Aguide=270, H=0)
    out = curves(pq)
    names = ("--", "-+", "+-", "++")
    return {k: np.asarray(v[1]).tolist() for k, v in zip(names, out, strict=True)}


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    cases = {}
    for name, c in CASES.items():
        lay = np.array(c["rows"], dtype=float)
        cases[name] = {
            "note": c["note"], "probe": c["probe"], "q": np.asarray(c["q"]).tolist(),
            # engine rows are built by the test from these (A^-2, isld positive = absorption)
            "rows": np.c_[lay[:, 0], lay[:, 1] * 1e-6, lay[:, 2] * 1e-6, lay[:, 3]].tolist(),
            "msld": (lay[:, 4] * 1e-6).tolist(), "mangle": lay[:, 5].tolist(),
            "blocks": [list(b) for b in c["blocks"]],
            "refl1d": refl1d_curves(c),
        }
    doc = {"source": "refl1d Experiment.reflectivity() with sample.layers.Repeat",
           "refl1d_commit": commit, "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
