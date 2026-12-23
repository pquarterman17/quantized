"""Coverage of the credible intervals by simulation (``calc.refl_posterior_is`` and
``calc.refl_posterior_nuts``).

The truth is drawn from the PRIOR (uniform inside the limits the sampler is given), a noisy data set
is simulated from it, the fit and the sampler are run on that data, and each 68 and 95 % central
interval is asked whether it holds the truth. With the prior the sampler assumes, a correct
sampler's intervals cover at exactly those rates (simulation-based calibration): this is the test,
and it includes truths that fall at a limit (the share within 5 % of the range of a limit is
reported on its own). Model types: ``film`` (one neutron film: thickness, SLD, roughness) and
``pnr`` (a magnetic film, two spin states: thickness, SLD, magnetic SLD, roughness).

    uv run python tools/refl_posterior_coverage.py out.jsonl film 200 [importance|nuts]
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity
from quantized.calc.refl_posterior_is import sample_reflectivity_importance
from quantized.calc.refl_posterior_nuts import sample_reflectivity_nuts


def _p(name: str, v: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": v, **kw}


BOX = {
    "film": {"L1.thickness": (150.0, 300.0), "L1.sld": (3e-6, 5e-6), "L1.roughness": (0.0, 12.0)},
    "pnr": {"L1.thickness": (150.0, 300.0), "L1.sld": (3e-6, 5e-6), "L1.msld": (0.0, 3e-6),
            "L1.roughness": (0.0, 12.0)},
}


def model(kind: str, values: dict[str, float], vary: bool) -> list[dict[str, Any]]:
    out = [_p("L0.sld", 0.0)]
    for name, (lo, hi) in BOX[kind].items():
        out.append(_p(name, values[name], vary=vary, min=lo, max=hi))
    out += [_p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]
    return out


def channels(kind: str) -> list[dict[str, Any]]:
    q = np.linspace(0.01, 0.2, 60).tolist()
    spins = (None,) if kind == "film" else ("+", "-")
    return [{"q": q, "r": [1.0] * 60, "dr": [1.0] * 60, "spin": s, "resolution": 0.02}
            for s in spins]


def one(kind: str, seed: int, sampler: str = "nuts") -> dict[str, Any]:
    rng = np.random.default_rng(seed)
    truth = {k: float(rng.uniform(lo, hi)) for k, (lo, hi) in BOX[kind].items()}
    ch = channels(kind)
    ev = evaluate_reflectivity(model(kind, truth, False), ch)
    for c, cur in zip(ch, ev["curves"], strict=True):
        m = np.array(cur["model"])
        sig = 0.04 * m + 1e-7
        c["r"] = (m + rng.normal(0, sig)).tolist()
        c["dr"] = sig.tolist()
    t0 = time.perf_counter()
    start = model(kind, truth, True)
    fit = fit_reflectivity(start, ch)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    start = [{**p, "value": got[p["name"]]} for p in start]
    if sampler == "importance":  # as the route runs it, without the fallback (a refusal is a row)
        out = sample_reflectivity_importance(start, ch, seed=seed, band_draws=10, fallback=False)
    else:
        out = sample_reflectivity_nuts(start, ch, chains=4, warmup=150, draws=200, seed=seed,
                                       band_draws=10, starts=1)
    row: dict[str, Any] = {"seed": seed, "kind": kind, "method": out["method"],
                           "seconds": time.perf_counter() - t0, "params": {}}
    if out["method"] != sampler:
        return row
    cv = out["convergence"]
    row.update(converged=cv["converged"], state=cv["state"], ess=cv["ess_bulk_min"],
               divergences=cv.get("divergences", 0), rhat=cv["rhat_max"], k=cv.get("pareto_k"))
    for p in out["parameters"]:
        lo, hi = BOX[kind][p["name"]]
        t = truth[p["name"]]
        row["params"][p["name"]] = {
            "truth": t, "i68": p["interval68"], "i95": p["interval95"],
            "near_limit": min(t - lo, hi - t) < 0.05 * (hi - lo)}
    return row


def main() -> None:
    path, kind, n = Path(sys.argv[1]), sys.argv[2], int(sys.argv[3])
    sampler = sys.argv[4] if len(sys.argv) > 4 else "importance"
    done = {json.loads(line)["seed"] for line in path.read_text().splitlines()} \
        if path.exists() else set()
    with path.open("a") as f:
        for seed in range(n):
            if seed in done:
                continue
            try:
                row = one(kind, seed, sampler)
            except Exception as exc:  # a failed run is a record, not a crash
                row = {"seed": seed, "kind": kind, "error": repr(exc)}
            f.write(json.dumps(row) + "\n")
            f.flush()
            print(seed, row.get("converged"), round(row.get("seconds", 0.0), 1), flush=True)


if __name__ == "__main__":
    main()
