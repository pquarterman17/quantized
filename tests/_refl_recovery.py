"""Synthetic experiments for the recovery tests: one film measured as several data sets,
noise from a seed, the truth known. ``pulls(experiment, seed)`` returns (fit - truth) / error for
every fitted value with an error bar."""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from quantized.calc.refl_domain import moment_domain
from quantized.calc.refl_fit import evaluate_reflectivity, fit_reflectivity

LAM = 4.75


def _p(name: str, value: float, **kw: Any) -> dict[str, Any]:
    return {"name": name, "value": value, **kw}


def _film(thick: float, vary: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    t = thick
    return [_p("L0.sld", 0.0), _p("L1.thickness", t, vary="t" in vary, min=0.6 * t, max=1.4 * t),
            _p("L1.sld", 4.0e-6), _p("L1.roughness", 5.0, vary="r" in vary, min=0.5, max=15.0),
            _p("L2.sld", 2.07e-6), _p("L2.roughness", 3.0)]


def _data(params: list[dict[str, Any]], chans: list[dict[str, Any]], seed: int
          ) -> list[dict[str, Any]]:
    """The chans with r = truth + 4 % noise (a Gaussian whose width is dr)."""
    flat = [{**c, "r": [1.0] * len(c["q"]), "dr": [1.0] * len(c["q"])} for c in chans]
    curves = evaluate_reflectivity([{**p, "vary": False} for p in params], flat)["curves"]
    rng = np.random.default_rng(seed)
    out = []
    for c, cur in zip(chans, curves, strict=True):
        m = np.array(cur["model"])
        dr = 0.04 * m
        out.append({**c, "r": (m + rng.normal(0, dr)).tolist(), "dr": dr.tolist()})
    return out


def _spread(params: list[dict[str, Any]], rng: np.random.Generator) -> list[dict[str, Any]]:
    """Start a fit away from the truth: every varying value moved a fifth of its range."""
    out = []
    for p in params:
        if p.get("vary"):
            lo, hi = p["min"], p["max"]
            p = {**p, "value": float(np.clip(p["value"] + rng.uniform(-0.2, 0.2) * (hi - lo),
                                             lo, hi))}
        out.append(p)
    return out


def pulls(truth: list[dict[str, Any]], chans: list[dict[str, Any]], seed: int
          ) -> dict[str, float] | None:
    """None when the fit did not reach the right fringe (its reduced chi-squared is above 2,
    which the fit's own verdict calls a model that does not fit): a local method started a
    fifth of a range away can slip a fringe, and that is not what is under test."""
    data = _data(truth, chans, seed)
    start = _spread(truth, np.random.default_rng(10_000 + seed))
    fit = fit_reflectivity(start, data, max_nfev=400)
    if fit["reduced_chi2"] > 2.0:
        return None
    want = {p["name"]: p["value"] for p in truth}
    out = {}
    for p in fit["parameters"]:
        if p["vary"] and p["stderr"]:
            out[p["name"]] = (p["value"] - want[p["name"]]) / p["stderr"]
    return out


def _q(theta_max: float, n: int = 90) -> np.ndarray:
    th = np.linspace(0.3, theta_max, n)
    return 4 * math.pi * np.sin(np.radians(th)) / LAM


def fields(k: int = 4) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """One film in ``k`` fields: shared thickness and roughness free, each field's own
    magnetic SLD free; ++ and -- of every field."""
    p = _film(300.0, ("t", "r"))
    moments = [0.4e-6 + 0.35e-6 * j for j in range(k)]
    p.append(_p("L1.msld", moments[0], vary=True, min=0.0, max=3e-6))
    chans = []
    q = _q(2.6)
    for j in range(k):
        sid = None if j == 0 else f"S{j + 1}"
        if j:
            p.append(_p(f"S{j + 1}.L1.msld", moments[j], vary=True, min=0.0, max=3e-6))
        for s in ("+", "-"):
            chans.append({"q": q.tolist(), "r": [], "spin": s, "stack": sid, "resolution": 0.03})
    return p, chans


def domains(k: int = 4) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """One film in ``k`` fields with a second domain; each field's own factor (``S2.mix.
    moment_scale``) is the value to recover, the share known."""
    first = _film(300.0, ("t",)) + [_p("L1.msld", 1.2e-6)]
    p = first + moment_domain(first, share=0.35, scale=0.8, angle=0.0)
    for q_ in p:
        if q_["name"] == "mix.fraction":
            q_.update(vary=False)
        if q_["name"] == "mix.moment_scale":
            q_.update(vary=True, value=0.8)
    for j in range(1, k):
        p.append(_p(f"S{j + 1}.mix.moment_scale", 0.8 - 0.55 * j / (k - 1) * 1.1, vary=True,
                    min=-1.0, max=1.0))
    chans = []
    q = _q(2.6)
    for j in range(k):
        for s in ("+", "-"):
            chans.append({"q": q.tolist(), "r": [], "spin": s,
                          "stack": None if j == 0 else f"S{j + 1}", "resolution": 0.03})
    return p, chans


def offset() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """A film with fringes over the whole range: offset, thickness and scale all free."""
    p = _film(300.0, ("t",)) + [_p("scale", 1.0, vary=True, min=0.7, max=1.3),
                                _p("theta_offset", 0.03, vary=True, min=-0.2, max=0.2)]
    q = _q(3.0, 120)
    return p, [{"q": q.tolist(), "r": [], "dq": (0.02 * q + 3e-4).tolist(), "wavelength": LAM}]


def broadening() -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Sample broadening, thickness and scale free (the roughness known)."""
    p = _film(300.0, ("t",)) + [_p("scale", 1.0, vary=True, min=0.7, max=1.3),
                                _p("sample_broadening", 0.03, vary=True, min=0.0, max=0.2)]
    q = _q(3.0, 120)
    return p, [{"q": q.tolist(), "r": [], "dq": (0.01 * q + 2e-4).tolist(), "wavelength": LAM,
                "angular_divergence": 0.02}]


EXPERIMENTS = {"fields": fields, "domains": domains, "offset": offset, "broadening": broadening}
