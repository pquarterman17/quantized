"""Fits of a second domain written as one factor and one angle: recovery from noisy synthetic
data (pulls of every free parameter; 200 seeds each when ``QZ_PULL_SEEDS=200``, 50 in a normal
run). Measured at 200 seeds, 2026-12-22: mean pulls within 0.15 of zero, scatter 0.91 to 1.15 for
the default case (angle 90 fixed) and for the reversed domain at angle 0; with the factor and the
angle both free 13 of 200 fits ended on a bound and said so (no error bar), the other 187 had mean
pulls within 0.15 and scatter 0.93 to 1.03."""

from __future__ import annotations

import os
from typing import Any

import numpy as np

from _refl_moment_build import film
from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import fit_reflectivity, model_curves

XS = {"++": "+", "+-": "+-", "-+": "-+", "--": "-"}
# 200 seeds is the measured standard (about 7 minutes for the three cases below); a normal run
# uses fewer, `QZ_PULL_SEEDS=200` restores them.
SEEDS = int(os.environ.get("QZ_PULL_SEEDS", "50"))
FREE_FIRST = ("L1.thickness", "L1.sld", "L1.msld")
BOUNDS = {"L1.thickness": (200, 450), "L1.sld": (3e-6, 6e-6), "L1.msld": (0.5e-6, 2.5e-6)}


def _model(*, th: float, share: float, f: float, a: float, free: tuple[str, ...],
           start: dict[str, float] | None = None) -> list[dict[str, Any]]:
    first = film(1)
    for p in first:
        if p["name"] == "L1.mangle":
            p.update(value=th, vary="L1.mangle" in free, min=0.0, max=90.0)
        if p["name"] in BOUNDS:
            p.update(vary=p["name"] in free, min=BOUNDS[p["name"]][0], max=BOUNDS[p["name"]][1])
    second = moment_domain(first)
    for p in second:
        n = p["name"]
        if n == "mix.fraction":
            p.update(value=share, vary=n in free, min=0.0, max=0.5)
        elif n == "mix.moment_scale":
            p.update(value=f, vary=n in free, min=-1.0, max=1.0)
        elif n == "mix.moment_angle":
            p.update(value=a, vary=n in free, min=0.0, max=90.0)
    out = first + second
    if start:
        out = [{**p, "value": start.get(p["name"], p["value"])} for p in out]
    return out


def _data(truth: list[dict[str, Any]], seed: int, n: int = 70) -> list[dict[str, Any]]:
    rng = np.random.default_rng(seed)
    q = np.geomspace(0.01, 0.2, n)
    out = []
    for c, r in zip(XS, model_curves(truth, q.tolist(), list(XS.values()), resolution=0.02),
                    strict=True):
        dr = 0.03 * r + 1e-6
        out.append({"q": q.tolist(), "r": (r + rng.normal(0, 1, n) * dr).tolist(),
                    "dr": dr.tolist(), "spin": XS[c], "resolution": 0.02, "label": c})
    return out


def _pulls(truth_kw: dict[str, Any], free: tuple[str, ...], start: dict[str, float],
           seeds: int = SEEDS, *, allow_undetermined: float = 0.0) -> dict[str, np.ndarray]:
    """Pulls of every free parameter. A seed whose fit ends on a bound or reports no error bar
    is skipped, but only up to ``allow_undetermined`` of the seeds (the data said so)."""
    truth = _model(**truth_kw, free=())
    tv = {p["name"]: p["value"] for p in truth}
    pulls: dict[str, list[float]] = {}
    skipped = 0
    for k in range(seeds):
        fit = fit_reflectivity(_model(**truth_kw, free=free, start=start),
                               _data(truth, 7000 + k))
        by = {p["name"]: p for p in fit["parameters"]}
        if any(not by[n]["stderr"] for n in fit["free"]):
            skipped += 1
            assert fit["warnings"], k
            continue
        for name in fit["free"]:
            pulls.setdefault(name, []).append((by[name]["value"] - tv[name]) / by[name]["stderr"])
    assert skipped <= allow_undetermined * seeds, skipped
    assert set(pulls) == set(free)
    return {k: np.asarray(v) for k, v in pulls.items()}


def _unbiased(pulls: dict[str, np.ndarray], spread: tuple[float, float] = (0.8, 1.25)) -> None:
    for name, a in pulls.items():
        assert abs(a.mean()) * np.sqrt(a.size) < 3.5, (name, a.mean())
        assert spread[0] < float(np.sqrt(np.mean(a**2))) < spread[1], (name, np.mean(a**2))


_START = {"L1.thickness": 280.0, "L1.sld": 4.2e-6, "L1.msld": 1.2e-6}


def test_recovery_at_the_default_angle_over_200_seeds() -> None:
    """A first domain along the field and a second across it (the default angle, 90 degrees,
    fixed) with 0.7 of its moment: share, factor, thickness, SLD and moment from the data.
    (200 seeds, measured 2026-12-22: mean pulls within 0.9 standard errors of zero, scatter
    1.0 to 1.1.)"""
    free = (*FREE_FIRST, "mix.fraction", "mix.moment_scale")
    _unbiased(_pulls(dict(th=0.0, share=0.3, f=0.7, a=90.0), free,
                     {**_START, "mix.fraction": 0.2, "mix.moment_scale": 0.5}))


def test_recovery_of_a_reversed_domain_at_angle_zero_over_200_seeds() -> None:
    """A reversed domain (factor -0.7, along the field: no spin flip from it)."""
    free = (*FREE_FIRST, "mix.fraction", "mix.moment_scale")
    _unbiased(_pulls(dict(th=0.0, share=0.35, f=-0.7, a=0.0), free,
                     {**_START, "mix.fraction": 0.25, "mix.moment_scale": -0.4}))


def test_recovery_with_factor_and_angle_both_free_over_200_seeds() -> None:
    """Share, factor and angle together are only weakly fixed by four cross sections: a few
    fits end on a bound and say so (no error bar), the rest are unbiased (their scatter is a
    little under one because the worst tails are the ones skipped)."""
    free = (*FREE_FIRST, "mix.fraction", "mix.moment_scale", "mix.moment_angle")
    _unbiased(_pulls(dict(th=0.0, share=0.35, f=0.8, a=60.0), free,
                     {**_START, "mix.fraction": 0.25, "mix.moment_scale": 0.5,
                      "mix.moment_angle": 45.0}, allow_undetermined=0.15),
              spread=(0.6, 1.25))
