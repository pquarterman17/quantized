"""Benchmark of the three posterior samplers on synthetic reflectivity fits.

Cases (all simulated here, seeded): ``xrr`` (one film), ``pnr`` (two layers, one magnetic, two spin
states), ``superlattice`` (25 repeats), ``fields4`` / ``fields8`` (one film in 4 or 8 fields) and
``sf_dom`` (4 fields, spin flip, two domains). Each is fitted, then sampled by one method, and one
JSON line is printed: wall time, the sampler's state, its effective sample size and diagnostics.

    uv run python tools/refl_posterior_bench.py importance xrr pnr fields4
    uv run python tools/refl_posterior_bench.py dream superlattice
    uv run python tools/refl_posterior_bench.py nuts xrr
"""

from __future__ import annotations

import json
import sys
import time
from pathlib import Path
from typing import Any

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tests"))

from _refl_recovery import _p, _q, _spread  # noqa: E402
from _refl_repeat_synth import block_model  # noqa: E402
from quantized.calc.refl_domain import moment_domain  # noqa: E402
from quantized.calc.refl_dream import sample_reflectivity  # noqa: E402
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity  # noqa: E402
from quantized.calc.refl_posterior_is import sample_reflectivity_importance  # noqa: E402
from quantized.calc.refl_posterior_nuts import sample_reflectivity_nuts  # noqa: E402

Case = tuple[list[dict[str, Any]], list[dict[str, Any]], Any]  # start, channels, repeats
CASES = ("xrr", "pnr", "superlattice", "fields4", "fields8", "sf_dom")


def _film(n: int, seed: int, mag: bool = False, xray: bool = False) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    p = [_p("L0.sld", 0.0)]
    for i in range(1, n + 1):
        t = float(rng.uniform(40, 300))
        sld = float(rng.uniform(15e-6, 70e-6) if xray else rng.uniform(1.5e-6, 9e-6))
        p += [_p(f"L{i}.thickness", t, vary=True, min=0.6 * t, max=1.5 * t),
              _p(f"L{i}.sld", sld, vary=True, min=0.5 * sld, max=1.6 * sld),
              _p(f"L{i}.roughness", float(rng.uniform(2, 10)), vary=True, min=0.0, max=20.0)]
        if mag and i == 1:
            p.append(_p("L1.msld", 1.0e-6, vary=True, min=0, max=3e-6))
    return p + [_p(f"L{n + 1}.sld", 20e-6 if xray else 2.07e-6),
                _p(f"L{n + 1}.roughness", 3.0, vary=True, min=0, max=12.0)]


def _simulate(params: list[dict[str, Any]], chans: list[dict[str, Any]], seed: int,
              reach: float, repeats: Any = None) -> Case:
    flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in chans]
    kw: dict[str, Any] = {"repeats": repeats} if repeats else {}
    curves = evaluate_reflectivity([{**p, "vary": False} for p in params], flat, **kw)["curves"]
    rng = np.random.default_rng(seed)
    data = []
    for c, cur in zip(chans, curves, strict=True):
        m = np.array(cur["model"])
        dr = np.maximum(0.04 * m, 1e-12)
        data.append({**c, "r": (m + rng.normal(0, dr)).tolist(), "dr": dr.tolist()})
    return _spread(params, np.random.default_rng(10_000 + seed), reach), data, repeats


def _value(name: str, v: float, vary: bool = True, lo: float | None = None,
           hi: float | None = None) -> dict[str, Any]:
    if lo is None or hi is None:
        lo, hi = (min(0.5 * v, 1.5 * v), max(0.5 * v, 1.5 * v)) if v else (-1e-6, 1e-6)
    return {"name": name, "value": v, "vary": vary, "min": lo, "max": hi, "tie": None}


def _fields(nf: int, flip: bool, dom: bool) -> Case:
    """One film in ``nf`` fields: shared structure; own magnetic SLDs, scale and moment angle."""
    layers = [(0, 0.0, 0), (35, 4.0e-6, 6), (120, 6.5e-6, 7), (40, 8.0e-6, 5), (200, 4.6e-6, 6),
              (0, 2.07e-6, 4)]
    ps: list[dict[str, Any]] = []
    n = len(layers)
    for i, (d, s, r) in enumerate(layers):
        if 0 < i < n - 1:
            ps.append(_value(f"L{i}.thickness", float(d)))
        ps.append(_value(f"L{i}.sld", s, vary=0 < i < n - 1) if s
                  else _value(f"L{i}.sld", 0.0, False, -1e-6, 1e-6))
        if i:
            ps.append(_value(f"L{i}.roughness", float(r), lo=0.5, hi=25))
    for f in range(nf):
        pre = "" if f == 0 else f"S{f + 1}."
        for i, m in ((2, 1.5e-6), (3, 2.5e-6)):
            ps.append(_value(f"{pre}L{i}.msld", m * (1 - 0.2 * f), lo=-4e-6, hi=4e-6))
        if flip:
            ps.append(_value(f"{pre}L3.mangle", 20.0 + 9 * f, lo=0, hi=90))
        ps.append(_value("scale" if f == 0 else f"S{f + 1}.scale", 1.0, lo=0.7, hi=1.3))
    ps.append(_value("background", 1e-7, lo=0, hi=1e-5))
    if dom:
        second = moment_domain(list(ps), share=0.3, scale=0.8, angle=60.0)
        for x in second:
            if x["name"] == "mix.fraction":
                x.update(value=0.3, vary=True, min=0.05, max=0.6, tie=None)
            elif x["name"] == "mix.moment_scale":
                x.update(vary=True, min=-1.0, max=1.0, tie=None)
            elif x["name"] == "mix.moment_angle":
                x.update(vary=True, min=-80.0, max=80.0, tie=None, value=40.0)
        ps += [{**x, "vary": x.get("vary", False), "tie": x.get("tie"), "min": x.get("min"),
                "max": x.get("max")} for x in second]
    q = np.linspace(0.008, 0.22, 180).tolist()
    spins = ("+", "+-", "-+", "-") if flip else ("+", "-")
    ch = [{"q": q, "r": [1e-3] * 180, "dr": [1e-3] * 180, "spin": sp, "resolution": 0.02,
           "stack": f"S{f + 1}", "scale": "scale" if f == 0 else f"S{f + 1}.scale"}
          for f in range(nf) for sp in spins]
    rng = np.random.default_rng(nf)
    for c, cur in zip(ch, evaluate_reflectivity(ps, ch)["curves"], strict=True):
        m = np.array(cur["model"])
        s = 0.02 * m + 2e-7
        c["r"] = np.maximum(m + rng.normal(0, s), 1e-9).tolist()
        c["dr"] = s.tolist()
    start = []
    for p in ps:
        if p["vary"]:
            lo, hi = p["min"], p["max"]
            floor = lo * 1.0001 if lo > 0 else lo
            p = {**p, "value": float(np.clip(p["value"] + rng.normal(0, 0.06) * (hi - lo),
                                             floor, hi))}
        start.append(p)
    return start, ch, None


def case(name: str) -> Case:
    if name == "xrr":
        p = _film(1, 100, xray=True) + [_p("scale", 1.0, vary=True, min=0.7, max=1.3),
                                        _p("background", 1e-7, vary=True, min=0, max=1e-5)]
        return _simulate(p, [{"q": np.linspace(0.01, 0.35, 160).tolist()}], 100, 0.12)
    if name == "pnr":
        ch = [{"q": _q(2.6, 80).tolist(), "spin": s, "resolution": 0.03} for s in ("+", "-")]
        return _simulate(_film(3, 302, mag=True), ch, 302, 0.12)
    if name == "superlattice":
        p, rep = block_model([(30.0, 4e-6, 0.0, 3.0), (15.0, 1e-6, 0.0, 2.0)], 25, cap=True,
                             top=None, free=True)
        ch = [{"q": np.linspace(0.01, 0.5, 200).tolist(), "resolution": 0.015}]
        return _simulate(p, ch, 702, 0.05, rep)
    nf, flip, dom = {"fields4": (4, False, False), "fields8": (8, False, False),
                     "sf_dom": (4, True, True)}[name]
    return _fields(nf, flip, dom)


def run(method: str, name: str) -> dict[str, Any]:
    start, chans, repeats = case(name)
    fit = fit_reflectivity(start, chans, repeats=repeats, max_nfev=300)
    got = {p["name"]: p["value"] for p in fit["parameters"]}
    pars = [{**p, "value": got[p["name"]]} for p in start]
    kw: dict[str, Any] = {"seed": 1, "repeats": repeats, "band_draws": 10, "deadline_s": 300.0}
    t = time.perf_counter()
    if method == "importance":
        out = sample_reflectivity_importance(pars, chans, fallback=False, **kw)
    elif method == "nuts":
        out = sample_reflectivity_nuts(pars, chans, **kw)
    else:  # the fit window's own settings
        out = sample_reflectivity(pars, chans, samples=10_000, burn=200, pop=4, **kw)
    cv = out["convergence"]
    keys = ("state", "converged", "stopped", "rhat_max", "rhat_split_max", "ess_bulk_min",
            "end_error95_max", "pareto_k", "divergences", "n_evaluations")
    return {"case": name, "method": out.get("method", "dream"), "free": len(out["free"]),
            "seconds": round(time.perf_counter() - t, 1),
            **{k: cv[k] for k in keys if k in cv}}


def main() -> None:
    method, names = sys.argv[1], sys.argv[2:] or list(CASES)
    for name in names:
        try:
            row = run(method, name)
        except ValueError as exc:  # a refusal is a result
            row = {"case": name, "method": method, "refused": str(exc)}
        print(json.dumps(row), flush=True)


if __name__ == "__main__":
    main()
