"""Simulation study for "do I need this layer?" (``calc.refl_layercheck``).

Many noisy data sets, with and without a thin layer, each checked by the quick verdict (and, for
a share of them, the thorough one); the verdict's statistic is recorded, and
``tools/refl_layercheck_table.py`` turns the records into error rates per strength, from which
``calc.refl_layercheck_verdict.CUTS`` were set.

Scenarios (``SCENARIOS``): a native oxide between a Ni film and Si (5 to 30 Angstrom), a magnetic
dead layer (PNR), an interlayer in a superlattice, a weak-contrast layer, the oxide again with
the errors reported 20 % too small and 20 % too large, and with a graded interface in the data
that the fitted models draw sharp. Truth ``0`` is the data made WITHOUT the layer.

    uv run python tools/refl_layercheck_study.py out.jsonl --seeds 0 40 --thorough-seeds 12 \
        --scenarios oxide,dead,superlattice
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

import numpy as np

from quantized.calc.refl_fit import evaluate_reflectivity
from quantized.calc.refl_layercheck import check_part, reduce_part

Model = tuple[list[dict[str, Any]], list[dict[str, Any]], dict[str, Any], dict[str, Any]]


def _p(name: str, v: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": v, **kw}


def _q(n: int = 90, q1: float = 0.22) -> list[float]:
    return np.linspace(0.01, q1, n).tolist()


def oxide(t: float, sld: float = 3.47e-6, film_sld: float = 9.4e-6) -> Model:
    """Ni on Si with an oxide layer ``t`` Angstrom thick (2 layers, neutrons)."""
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 300.0, vary=True, min=250.0, max=350.0),
          _p("L1.sld", film_sld, vary=True, min=0.85 * film_sld, max=1.15 * film_sld),
          _p("L1.roughness", 6.0, vary=True, min=1.0, max=12.0),
          _p("L2.thickness", max(t, 0.0), vary=True, min=0.0, max=50.0),
          _p("L2.sld", sld, vary=True, min=0.7 * sld, max=1.3 * sld),
          _p("L2.roughness", 3.0, vary=True, min=0.0, max=8.0),
          _p("L3.sld", 2.07e-6), _p("L3.roughness", 2.0, vary=True, min=0.0, max=8.0)]
    ch = [{"q": _q(), "resolution": 0.02}]
    return ps, ch, {}, {"kind": "layer", "layer": 2}


def weak(t: float) -> Model:
    """An interdiffusion layer: its SLD (3.0) lies between the film's (4.0) and the substrate's
    (2.07), so it only smooths the one interface: the weakest contrast a layer can have."""
    return oxide(t, sld=3.0e-6, film_sld=4.0e-6)


def dead(t: float) -> Model:
    """A magnetic film on Si with a dead layer (no moment) of ``t`` Angstrom at its foot, PNR."""
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 250.0, vary=True, min=200.0, max=300.0),
          _p("L1.sld", 2.3e-6, vary=True, min=1.8e-6, max=2.8e-6),
          _p("L1.roughness", 5.0, vary=True, min=1.0, max=10.0),
          _p("L1.msld", 1.9e-6, vary=True, min=1.0e-6, max=2.8e-6),
          _p("L1.dead_below", t, vary=True, min=0.0, max=40.0),
          _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0, vary=True, min=0.0, max=8.0)]
    q = _q(70, 0.2)
    return ps, [{"q": q, "spin": s, "resolution": 0.02} for s in ("+", "-")], {}, {
        "kind": "dead_layers", "layer": 1}


def superlattice(t: float) -> Model:
    """[Ni 50 / interlayer t / Ti 40] x 8 on Si: is there an interlayer between Ni and Ti?"""
    ps = [_p("L0.sld", 0.0), _p("L1.thickness", 50.0, vary=True, min=40.0, max=60.0),
          _p("L1.sld", 9.4e-6), _p("L1.roughness", 3.0, vary=True, min=0.5, max=8.0),
          _p("L2.thickness", t, vary=True, min=0.0, max=20.0),
          _p("L2.sld", 5.0e-6, vary=True, min=3.0e-6, max=7.0e-6),
          _p("L2.roughness", 2.0, vary=True, min=0.0, max=6.0),
          _p("L3.thickness", 40.0, vary=True, min=30.0, max=50.0),
          _p("L3.sld", -1.95e-6), _p("L3.roughness", 3.0, vary=True, min=0.5, max=8.0),
          _p("L4.sld", 2.07e-6), _p("L4.roughness", 3.0)]
    return ps, [{"q": _q(120, 0.3), "resolution": 0.015}], {
        "repeats": [{"first": 1, "last": 3, "count": 8}]}, {"kind": "layer", "layer": 2}


def graded_truth(t: float) -> Model:
    """The oxide scenario, but the data have a graded Ni / oxide interface (three 4 Angstrom
    steps) the sharp fitted models cannot draw: a slightly wrong model."""
    ps, ch, kw, part = oxide(t)
    return ps, ch, kw, part


SCENARIOS: dict[str, tuple[Callable[[float], Model], list[float], float, bool]] = {
    # name: (builder, thicknesses, error scale reported, graded truth)
    "oxide": (oxide, [0, 5, 10, 20, 30], 1.0, False),
    "weak": (weak, [0, 10, 20, 30], 1.0, False),
    "dead": (dead, [0, 5, 10, 20], 1.0, False),
    "superlattice": (superlattice, [0, 4, 8, 15], 1.0, False),
    "errors_small": (oxide, [0, 5, 10, 20, 30], 0.8, False),
    "errors_large": (oxide, [0, 5, 10, 20, 30], 1.2, False),
    "graded": (oxide, [0, 5, 10, 20, 30], 1.0, True),
    "oxide_log": (oxide, [0, 5, 10, 20, 30], 1.0, False),  # log weighting: no chi-squared
}


def _truth_model(builder: Callable[[float], Model], t: float, graded: bool
                 ) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The parameters the data are made from, and the repeats of that model."""
    if t > 0:
        full, _ch, kw, _part = builder(t)
        truth, tkw = full, kw
    else:
        full, ch, kw, part = builder(15.0)
        flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in ch]
        red = reduce_part(full, flat, kw.get("graded"), kw.get("repeats"), part)
        truth, tkw = red.parameters, {"repeats": red.repeats, "graded": red.graded}
    truth = [{**p, "vary": False} for p in truth]
    if graded:
        truth, tkw = _grade(truth), {}
    return truth, tkw


def _grade(truth: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Insert three 4 Angstrom steps between layer 1 (the film) and what lies below it."""
    names = {p["name"]: p for p in truth}
    film, below = names["L1.sld"]["value"], names["L2.sld"]["value"]
    out = []
    for p in truth:
        head = p["name"].split(".")[0]
        i = int(head[1:]) if head[0] == "L" and head[1:].isdigit() else -1
        if i < 2:
            out.append(p)
            continue
        out.append({**p, "name": f"L{i + 3}." + p["name"].split(".", 1)[1]})
    for j in range(3):
        f = (j + 1) / 4.0
        out += [_p(f"L{2 + j}.thickness", 4.0), _p(f"L{2 + j}.sld", film + f * (below - film)),
                _p(f"L{2 + j}.roughness", 1.0)]
    return out


def one(scenario: str, t: float, seed: int, thorough: bool) -> dict[str, Any]:
    builder, _ts, scale, graded = SCENARIOS[scenario]
    full, ch, kw, part = builder(t if t > 0 else 15.0)
    truth, tkw = _truth_model(builder, t, graded)
    flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in ch]
    ev = evaluate_reflectivity(truth, flat, **{k: v for k, v in tkw.items() if v})
    rng = np.random.default_rng(1000 * seed + int(t) + 17)
    data = []
    for c, cur in zip(flat, ev["curves"], strict=True):
        m = np.array(cur["model"])
        sigma = 0.03 * m + 1e-7
        data.append({**c, "r": (m + rng.normal(0, sigma)).tolist(),
                     "dr": (scale * sigma).tolist()})
    # the fitted values the user would bring: the truth's own values for what is shared
    start = []
    for p in full:
        if p.get("vary"):
            lo, hi = float(p["min"]), float(p["max"])
            v = float(np.clip(p["value"] + rng.normal(0, 0.03) * (hi - lo), lo, hi))
            start.append({**p, "value": v})
        else:
            start.append(p)
    t0 = time.perf_counter()
    out = check_part(start, data, part, graded=kw.get("graded"), repeats=kw.get("repeats"),
                     thorough=thorough, seed=seed, hints=False,
                     weighting="log" if scenario.endswith("_log") else "dr")
    row = {"scenario": scenario, "t": t, "seed": seed, "present": t > 0,
           "dk": out["information"]["delta_k"],
           "seconds": time.perf_counter() - t0,
           "bic_nats": out["information"]["bic_nats"], "aicc_nats": out["information"]["aicc_nats"],
           "red_full": out["error_scale"]["reduced"], "form": out["error_scale"]["form"],
           "judge": out["error_scale"]["judge"], "refit_ok": out["refit"]["ok"],
           "state": out["verdict"]["state"], "kind": out["verdict"]["kind"],
           "statistic": out["verdict"]["statistic"]}
    if thorough and out["evidence"]:
        e = out["evidence"]
        row.update(lnbf=e["log_bayes_factor"], lnbf_err=e["log_bayes_factor_err"],
                   method=e["with"]["method"])
    return row


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out")
    ap.add_argument("--seeds", nargs=2, type=int, default=[0, 20])
    ap.add_argument("--thorough-seeds", type=int, default=0, help="seeds below this also thorough")
    ap.add_argument("--scenarios", default=",".join(SCENARIOS))
    a = ap.parse_args()
    done = set()
    path = Path(a.out)
    if path.exists():
        for line in path.read_text(encoding="utf8").splitlines():
            r = json.loads(line)
            done.add((r["scenario"], r["t"], r["seed"]))  # any record of it (thorough or not)
    with path.open("a", encoding="utf8") as f:
        for name in a.scenarios.split(","):
            for t in SCENARIOS[name][1]:
                for seed in range(*a.seeds):
                    thorough = seed < a.thorough_seeds
                    if (name, float(t), seed) in done:
                        continue
                    try:
                        row = one(name, float(t), seed, thorough)
                    except Exception as exc:  # a failed check is a record, not a crash
                        row = {"scenario": name, "t": float(t), "seed": seed, "error": repr(exc),
                               "kind": "thorough" if thorough else "quick"}
                    f.write(json.dumps(row) + "\n")
                    f.flush()
                    print(name, t, seed, row.get("state"), round(row.get("statistic", 0.0), 1),
                          round(row.get("seconds", 0.0), 1), flush=True)


if __name__ == "__main__":
    sys.exit(main())
