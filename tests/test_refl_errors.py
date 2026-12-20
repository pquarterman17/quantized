"""Reflectivity standard errors with an undetermined parameter (calc/refl_errors.py).

A roughness near zero has a Jacobian column that vanishes with its value, so a
plain pseudo-inverse gave it an error far beyond its allowed range and leaked
that into every correlated thickness/SLD (Nickelate L1 thickness 6.9 A against
1.4 A with it held, 2026-12-20). The checks are against KNOWN TRUTH: noise
copies of a simulated bilayer, reported error against the real scatter.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from quantized.calc.refl_errors import reflectivity_errors
from quantized.calc.refl_fit import fit_reflectivity

FIXTURES = Path(__file__).parent / "fixtures" / "baselines"
DEG = 1e-6
TRUTH = {  # tools/baselines/reflectometry.py `_BILAYER`
    "L1.thickness": 300.0, "L1.sld": 3.0e-6, "L2.thickness": 150.0, "L2.sld": 5.5e-6,
    "L2.roughness": 4.0, "L3.roughness": 3.0,
}


def P(name: str, value: float, lo: float | None = None, hi: float | None = None) -> dict[str, Any]:
    p: dict[str, Any] = {"name": name, "value": value, "vary": lo is not None, "tie": None}
    if lo is not None:
        p["min"], p["max"] = lo, hi
    return p


def model_params(rough1: float, *, free_rough1: bool, start: float | None = None,
                 truth: bool = False) -> list[dict[str, Any]]:
    t = TRUTH if truth else {"L1.thickness": 296.0, "L2.thickness": 153.0, "L1.sld": 2.8e-6,
                             "L2.sld": 5.2e-6}
    free = not truth
    def lim(v: float, lo: float, hi: float) -> tuple[float, float | None, float | None]:
        return (v, lo, hi) if free else (v, None, None)
    return [
        P("L0.thickness", 0), P("L0.sld", 0), P("L0.isld", 0), P("L0.roughness", 0),
        P("L1.thickness", *lim(t["L1.thickness"], 250, 350)),
        P("L1.sld", *lim(t["L1.sld"], 2e-6, 4e-6)), P("L1.isld", 0.05e-6),
        P("L1.roughness", *(((rough1 if start is None else start), 0, 15) if free_rough1 and free
                            else (rough1, None, None))),
        P("L2.thickness", *lim(t["L2.thickness"], 120, 190)),
        P("L2.sld", *lim(t["L2.sld"], 4e-6, 7e-6)), P("L2.isld", 0.08e-6),
        P("L2.roughness", TRUTH["L2.roughness"]),
        P("L3.thickness", 0), P("L3.sld", 2.07e-6), P("L3.isld", 0.02e-6),
        P("L3.roughness", TRUTH["L3.roughness"]),
        P("scale", 1.0, *lim(1.0, 0.8, 1.2)[1:]) if free else P("scale", 1.0),
        P("background", 1e-7, 0, 1e-5) if free else P("background", 1e-7),
    ]


def by_name(out: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {p["name"]: p for p in out["parameters"]}


def _copy(seed: int) -> dict[str, Any]:
    """One noisy copy of the bilayer with L1.roughness = 0 (3 % noise)."""
    q, _r, _dr, dq = np.loadtxt(FIXTURES / "xrr_bilayer_kiessig.refl", comments="#").T
    truth = model_params(0.0, free_rough1=False, truth=True)
    ref = fit_reflectivity(truth, [{"q": q, "r": np.ones_like(q), "dr": np.ones_like(q), "dq": dq}])
    m = np.asarray(ref["curves"][0]["model"])
    dr = 0.03 * m
    rng = np.random.default_rng(seed)
    return {"q": q, "dq": dq, "r": m + rng.normal(0, 1, m.size) * dr, "dr": dr}


def _fit_copy(chan: dict[str, Any], *, free_rough: bool) -> dict[str, Any]:
    return fit_reflectivity(model_params(0.0, free_rough1=free_rough, start=1e-3),
                            [chan], max_nfev=300)


def test_roughness_near_zero_does_not_inflate_the_correlated_errors() -> None:
    ratios, scatter, held, free = [], [], [], []
    for seed in range(14):
        chan = _copy(seed)
        a = _fit_copy(chan, free_rough=True)
        b = _fit_copy(chan, free_rough=False)
        pa, pb = by_name(a), by_name(b)
        scatter.append(pa["L1.thickness"]["value"])
        free.append(pa["L1.thickness"]["stderr"])
        held.append(pb["L1.thickness"]["stderr"])
        ratios.append(pa["L1.roughness"])
    # every copy that left the roughness at its floor reports no error for it, and
    # says so; none reports one beyond its own 0-15 A range
    for r in ratios:
        assert r["stderr"] is None or r["stderr"] < 15.0
    assert any(r["not_determined"] or r["at_bound"] for r in ratios)
    med_free, med_held = float(np.median(free)), float(np.median(held))
    real = float(np.std(scatter))
    # the thickness error stays within a factor of the held-roughness error and
    # of the real scatter (before the fix it was ~5-20x too wide)
    assert med_free < 2.0 * med_held + 1e-9
    assert 0.5 * real < med_free < 3.0 * real


def test_real_correlation_is_kept_when_both_are_determined() -> None:
    # two strongly correlated but well-determined parameters keep their joint error
    rng = np.random.default_rng(0)
    base = rng.normal(size=(200, 1))
    jac = 30.0 * np.hstack([base, base + 0.05 * rng.normal(size=(200, 1)),
                            rng.normal(size=(200, 1))])
    x = np.array([0.5, 0.5, 0.5])
    e = reflectivity_errors(jac, x, 1.0, degenerate_ratio=DEG)
    assert not e.held.any()
    plain = np.linalg.inv(jac.T @ jac)
    assert np.allclose(e.cov_x, plain)


def test_error_beyond_the_allowed_range_is_held_and_named() -> None:
    rng = np.random.default_rng(1)
    jac = 30.0 * rng.normal(size=(200, 3))
    jac[:, 2] = 1e-4 * rng.normal(size=200) + 0.4 * jac[:, 0]  # nearly collinear, tiny
    x = np.array([0.4, 0.5, 0.01])
    e = reflectivity_errors(jac, x, 1.0, degenerate_ratio=DEG)
    assert e.too_wide[2] and not e.too_wide[:2].any()
    assert np.isnan(e.cov_x[2]).all()
    # the others equal the covariance computed without that column
    sub = np.linalg.inv(jac[:, :2].T @ jac[:, :2])
    assert np.allclose(e.cov_x[:2, :2], sub)


def test_parameter_on_a_bound_keeps_its_leak_when_linear() -> None:
    # a background at 0 is linear in R: its column is a real source of the others' error
    rng = np.random.default_rng(2)
    jac = 30.0 * rng.normal(size=(100, 3))
    jac[:, 2] = jac[:, 0] * 0.7 + 9.0 * rng.normal(size=100)
    e = reflectivity_errors(jac, np.array([0.3, 0.6, 0.0]), 1.0, degenerate_ratio=DEG)
    assert e.at_bound[2] and not e.too_wide.any()
    assert np.allclose(e.cov_x[0, 0], np.linalg.inv(jac.T @ jac)[0, 0])
    assert np.isnan(e.cov_x[2]).all()


def test_fit_names_the_undetermined_parameter() -> None:
    chan = _copy(3)
    out = _fit_copy(chan, free_rough=True)
    r = by_name(out)["L1.roughness"]
    if r["stderr"] is None:
        assert r["not_determined"] or r["at_bound"]
        assert any("L1.roughness" in w for w in out["warnings"])
    for name, p in by_name(out).items():
        if p["vary"] and p["stderr"] is None:
            assert p["not_determined"] or p["at_bound"], name
