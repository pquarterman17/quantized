"""Freeze refl1d's reflectivity of drifted repeat blocks (``tests/golden/refl_drift_refl1d.json``).

``calc/refl_period.py`` writes a block with a linear drift out period by period; refl1d is only
the oracle for the reflectivity of the resulting stack. Every period is built here from the rule
stated in ``calc/refl_period`` (thickness times ``1 + t_drift * u``, roughness plus
``s_drift * u``, ``u`` from -1/2 to +1/2) as ordinary refl1d ``Slab`` layers, so refl1d's own
engine (not ours) computes the curve. No refl1d code is copied.

Usage (refl1d is NOT a quantized dependency; use its own environment):

    PYTHONPATH=<refl1d checkout> <refl1d python> tools/freeze_refl_drift_fixture.py \
        <refl1d checkout> tests/golden/refl_drift_refl1d.json

Conventions are those of ``tools/freeze_refl_repeat_fixture.py`` (refl1d lists layers substrate
first; its ``Slab.interface`` is the roughness above the slab, our ``roughness``).
"""

from __future__ import annotations

import json
import subprocess
import sys
from typing import Any

import numpy as np

SI = 2.07
# name -> (probe, [(d, sld, isld, sig)] of ONE period in table order, count, t_drift, s_drift,
#          cap above, substrate (sld, isld, sig), q)
CASES: dict[str, dict[str, Any]] = {
    "neutron_bilayer": {
        "probe": "neutron", "period": [(30, 9.4, 0.0, 3.0), (15, -1.95, 0.0, 2.5)], "count": 12,
        "td": 0.18, "sd": 1.2, "cap": (40, 4.5, 0.0, 3.0), "sub": (SI, 0.0, 3.0),
        "q": np.linspace(0.006, 0.30, 220)},
    "xray_trilayer": {
        "probe": "xray", "period": [(25, 56.0, 2.0, 2.0), (12, 30.0, 0.3, 2.0),
                                     (18, 70.0, 3.0, 2.5)], "count": 9,
        "td": -0.3, "sd": -1.5, "cap": None, "sub": (20.1, 0.46, 2.5),
        "q": np.linspace(0.02, 0.5, 240)},
}


def u(p: int, n: int) -> float:
    return 0.0 if n == 1 else (p - (n - 1) / 2) / (n - 1)


def written(c: dict[str, Any]) -> list[list[float]]:
    """All film rows (d, sld, isld, sig) top to bottom, the drift applied."""
    rows = [list(c["cap"])] if c["cap"] else []
    for p in range(c["count"]):
        for d, sld, isld, sig in c["period"]:
            rows.append([d * (1 + c["td"] * u(p, c["count"])), sld, isld,
                         sig + c["sd"] * u(p, c["count"])])
    return rows


def refl1d_curve(c: dict[str, Any]) -> list[float]:
    from refl1d.names import SLD, Experiment, QProbe, Slab

    rows = written(c)
    q = np.asarray(c["q"], dtype=float)
    layers = [Slab(SLD(f"s{i}", rho=r[1], irho=r[2]), r[0], r[3]) for i, r in enumerate(rows)]
    sub = Slab(SLD("sub", rho=c["sub"][0], irho=c["sub"][1]), 0, c["sub"][2])
    stack = sub
    for lay in layers[::-1]:  # bottom to top
        stack = stack | lay
    stack = stack | Slab(SLD("air", rho=0.0), 0, 0)
    probe = QProbe(q, np.zeros_like(q), intensity=1, background=0)
    return [float(x) for x in np.asarray(Experiment(sample=stack, probe=probe).reflectivity()[1])]


def main() -> None:
    checkout, dest = sys.argv[1], sys.argv[2]
    commit = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True,
                            text=True, check=True).stdout.strip()
    cases = {}
    for name, c in CASES.items():
        cases[name] = {
            "q": np.asarray(c["q"]).tolist(), "period": c["period"], "count": c["count"],
            "t_drift": c["td"], "s_drift": c["sd"], "cap": c["cap"], "sub": c["sub"],
            "rows_refl1d_units": written(c), "refl1d": refl1d_curve(c)}
    doc = {"source": "refl1d Experiment.reflectivity() of the drifted stack as plain slabs",
           "refl1d_commit": commit, "cases": cases}
    with open(dest, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, separators=(",", ":"))
    print(f"{len(cases)} cases, refl1d {commit[:10]} -> {dest}")


if __name__ == "__main__":
    main()
