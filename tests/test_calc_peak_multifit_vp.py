"""Variable projection for the joint peak fit (``peak_multifit_vp``) and the background degree
chosen from the data (``peak_multifit_bg``).

La2NiO4_1.xrdml (25 peaks, a falling low-angle background) stopped at the 10 s limit with
R^2 0.884 and no uncertainties at degree 1. The model is linear in heights and background, so
those are solved exactly and only centres and widths are searched; the result must be the
full problem's bounded minimum, which scipy confirms from several starts.
"""

from __future__ import annotations

import itertools
import math
import time
from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient
from scipy.optimize import least_squares

import quantized.calc.peak_multifit_vp as vp
from quantized.app import app
from quantized.calc.peak_ka2 import Ka2Spec
from quantized.calc.peak_multifit import (
    _build_composite_model,
    _composite_eval,
    _shape,
    fit_multi_peak,
)
from quantized.calc.peak_multifit_polish import free_bounds
from quantized.calc.peak_windows import fit_windows
from quantized.calc.peak_xrd import find_xrd_peaks
from quantized.io.registry import import_auto

client = TestClient(app)
CU = Ka2Spec.make(1.5406, 1.5444, 0.5)


def _lor(x: np.ndarray, h: float, c: float, w: float) -> np.ndarray:
    return np.asarray(h / (1.0 + 4.0 * ((x - c) / w) ** 2))


def _scan(bg_degree: int, seed: int = 3) -> tuple[np.ndarray, np.ndarray, list[dict[str, float]]]:
    rng = np.random.default_rng(seed)
    x = np.linspace(10.0, 90.0, 4000)
    t = (x - 50.0) / 40.0
    bg = (
        200.0
        + {1: 30.0 * t, 2: 30.0 * t + 90.0 * t**2, 3: 30.0 * t + 90.0 * t**2 - 60.0 * t**3}[
            bg_degree
        ]
    )
    truth = [(300.0, 25.0, 0.3), (120.0, 40.0, 0.4), (500.0, 55.0, 0.3), (80.0, 70.0, 0.5)]
    y = bg + sum(_lor(x, h, c, w) for h, c, w in truth) + rng.normal(0.0, 2.0, x.size)
    return x, y, [{"center": c + 0.03, "fwhm": w * 1.1, "height": h * 0.8} for h, c, w in truth]


def _setup(
    x: np.ndarray, y: np.ndarray, seeds: list[dict[str, float]], deg: int, model: str = "Lorentzian"
) -> Any:
    p0, npp, _, centres = _build_composite_model(x, y, seeds, model, deg, faithful=False)
    emap = np.eye(p0.size)
    lo, hi = free_bounds(
        emap, len(seeds), npp, x, centres, None, np.array([s["fwhm"] for s in seeds])
    )
    return p0, npp, emap, lo, hi


def test_the_jacobian_is_the_exact_projected_one(monkeypatch: pytest.MonkeyPatch) -> None:
    x, y, seeds = _scan(2)
    p0, npp, emap, lo, hi = _setup(x, y, seeds, 2)
    cap: dict[str, Any] = {}

    def fake(fun: Any, x0: Any, _b: Any, **kw: Any) -> Any:
        cap.update(fun=fun, jac=kw["jac"], x0=x0)
        return type("S", (), {"x": x0, "status": "converged"})()

    monkeypatch.setattr(vp, "solve_bounded", fake)
    vp.vp_fit(
        lambda xx, h, c, w, e: _shape("Lorentzian", xx, h, c, w, e),
        x,
        y,
        None,
        n_peaks=4,
        n_per_peak=npp,
        n_bg=3,
        emap=emap,
        p_free0=p0,
        lo=lo,
        hi=hi,
        ka2=CU,
        deadline_s=None,
    )
    q = cap["x0"] * 1.004
    j = cap["jac"](q)
    step = 1e-6 * np.maximum(np.abs(q), 1e-3)
    jn = np.column_stack(
        [
            (cap["fun"](q + np.eye(q.size)[k] * step[k]) - cap["fun"](q)) / step[k]
            for k in range(q.size)
        ]
    )
    assert np.abs(j - jn).max() / np.abs(jn).max() < 1e-3


@pytest.mark.parametrize("deg", [1, 3])
def test_the_projected_optimum_is_the_full_bounded_minimum(deg: int) -> None:
    x, y, seeds = _scan(3)
    n = len(seeds)
    p0, npp, emap, lo, hi = _setup(x, y, seeds, deg)
    shape = lambda xx, h, c, w, e: _shape("Lorentzian", xx, h, c, w, e)  # noqa: E731
    pf, cost, ok = vp.vp_fit(
        shape,
        x,
        y,
        None,
        n_peaks=n,
        n_per_peak=npp,
        n_bg=deg + 1,
        emap=emap,
        p_free0=p0,
        lo=lo,
        hi=hi,
        ka2=CU,
        deadline_s=20.0,
    )
    assert ok and np.all(pf[[k * npp for k in range(n)]] >= 0.0)  # heights stay non-negative
    best = math.inf
    rng = np.random.default_rng(0)
    for start in range(4):  # the seed and three perturbed starts
        q0 = np.clip(
            p0 * (1.0 + (0.0 if start == 0 else 0.05) * rng.standard_normal(p0.size)), lo, hi
        )
        fun = lambda p: _composite_eval(p, x, n, npp, deg + 1, "Lorentzian", CU) - y  # noqa: E731
        best = min(
            best,
            float(
                np.sum(
                    least_squares(fun, q0, bounds=(lo, hi), x_scale="jac", max_nfev=400).fun ** 2
                )
            ),
        )
    assert cost <= best * (1.0 + 1e-3)


def test_the_degree_follows_the_background_and_a_typed_one_is_kept() -> None:
    chosen = {}
    for deg in (1, 2, 3):
        x, y, seeds = _scan(deg)
        chosen[deg] = fit_multi_peak(x, y, seeds, polish=True, bg_auto=True)["bgDegree"]
    assert chosen[1] == 1 and chosen[2] in (2, 3) and chosen[3] in (3, 4)
    x, y, seeds = _scan(3)
    typed = fit_multi_peak(x, y, seeds, bg_degree=1, polish=True)
    assert typed["bgDegree"] == 1 and typed["bgAuto"] is False  # never overridden


def test_a_fit_that_is_cut_short_reports_no_uncertainty(monkeypatch: pytest.MonkeyPatch) -> None:
    # The clock is the test's own, one second on at every reading, so the limit always passes. A
    # real 1 ms limit is a race: Windows' clock ticks every ~15 ms and the joint fit is always
    # given at least 50 ms, so a fast machine finished the fit (seen in CI).
    ticks = itertools.count()
    monkeypatch.setattr(time, "monotonic", lambda: float(next(ticks)))
    x, y, seeds = _scan(3)
    r = fit_multi_peak(x, y, seeds, bg_degree=1, polish=True, deadline_s=0.001)
    assert r["converged"] is False and "time limit" in r["fitMessage"]
    assert all(
        p["centerErr"] is None and p["fwhmErr"] is None and p["areaErr"] is None for p in r["peaks"]
    )


def test_the_route_chooses_and_reports_the_degree() -> None:
    x, y, seeds = _scan(2)
    body = {"x": x.tolist(), "y": y.tolist(), "peaks": seeds, "bg_auto": True}
    out = client.post("/api/peaks/fit-multi", json=body).json()
    assert out["bgAuto"] is True and out["bgDegree"] in (2, 3) and out["converged"]


def _corpus(
    corpus_dir: Any, rel: str
) -> tuple[np.ndarray, np.ndarray, list[dict[str, float]], Ka2Spec | None]:
    path = corpus_dir / rel
    if not path.is_file():
        pytest.skip(f"{rel} not in the corpus")
    d = import_auto(path)
    x = np.asarray(d.time, float)
    y = np.asarray(d.values, float)
    y = y[:, 0] if y.ndim == 2 else y
    md = d.metadata
    spec = (
        Ka2Spec.make(md["wavelength_a"], md["alpha2"], md["ka2_ratio"])
        if md.get("alpha2") and md.get("wavelength_a")
        else None
    )
    peaks, _, _ = find_xrd_peaks(x, y, ka2=spec)
    return (
        x,
        y,
        [{"center": p["center"], "fwhm": p["fwhm"], "height": p["height"]} for p in peaks],
        spec,
    )


@pytest.mark.realdata
@pytest.mark.parametrize(
    "rel,degrees",
    [
        ("panalytical/xrd/La2NiO4_1.xrdml", (3, 4)),
        ("panalytical/xrd/nist_gonio_galipix3d.xrdml", (2, 4)),
        ("bruker/xrd/xylib_BT86.raw", (2, 4)),
        ("bruker/xrd/xylib_Cu3Au.raw", (1, 3)),
        ("panalytical/xrd/pynxtools_gonio_pixcel1d.xrdml", (1, 3)),
    ],
)
def test_default_settings_converge_with_uncertainties_inside_the_limit(
    corpus_dir: Any, rel: str, degrees: tuple[int, int]
) -> None:
    x, y, seeds, spec = _corpus(corpus_dir, rel)
    lo, hi = fit_windows([s["center"] for s in seeds], [s["fwhm"] for s in seeds])
    t0 = time.perf_counter()
    r = fit_multi_peak(
        x, y, seeds, polish=True, ka2=spec, bg_auto=True, deadline_s=60.0
    )  # the app's defaults (degree from the data), but for a limit a loaded machine cannot reach
    assert time.perf_counter() - t0 < 30.0 and r["converged"]  # 0.3-3 s alone
    assert degrees[0] <= r["bgDegree"] <= degrees[1]
    for k, p in enumerate(r["peaks"]):
        assert lo[k] - 1e-9 <= p["center"] <= hi[k] + 1e-9
        assert (
            p["centerErr"] is not None or p["atBound"]
        )  # an uncertainty, or the reason there is none
    assert sum(1 for p in r["peaks"] if p["centerErr"] is not None) >= 0.8 * len(seeds)


@pytest.mark.realdata
def test_la2nio4_at_the_reference_settings(corpus_dir: Any) -> None:
    x, y, seeds, spec = _corpus(corpus_dir, "panalytical/xrd/La2NiO4_1.xrdml")
    r = fit_multi_peak(x, y, seeds, polish=True, ka2=spec, bg_auto=True)
    assert (
        len(seeds) == 25 and r["R2"] > 0.984
    )  # v0.56.0 read 0.984 with a stray wide peak for background
