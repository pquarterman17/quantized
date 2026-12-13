"""Wave 34 invspoly-fused: InvsPoly's start evaluation without a design matrix or an SVD.

``fit_guess_invspoly.make_solver`` scores a start point in closed form (mean-centred two-column
regression) where the generic search built a (n, 2) design and called ``lstsq``. The search, the
grids, the vetoes and the polish are unchanged, so the start is the same to round-off (the
residual sums below are the old search's, recorded before the change, as in wave 33). Work is
counted, not timed, so nothing depends on machine load; the one timing check is a ratio of two
loops in the same process.
"""

from __future__ import annotations

import time

import numpy as np
import pytest

import quantized.calc.fit_guess_tools as tools
from quantized.calc.fit_guess_invspoly import make_solver
from quantized.calc.fit_guess_origin_generic import _well_conditioned, build_generic_guesses
from quantized.calc.fit_models import evaluate
from quantized.calc.fit_models_origin_dsl import SPECS

POLE = [-0.7359, 1.242, 2.481, 0.3751, 2.535, -0.4576, -0.3085]
SMOOTH = [0.2, 2.5, 2.0, 3.0, 0.4, 0.05, 0.01]
# seed -> sum((y - fit)^2) of the old (lstsq) search, sigma 0.01, 60 points on [0, 5]
OLD_SSR = {
    ("pole", 0): 0.00410691301759859, ("pole", 1): 0.004246013836256945,
    ("pole", 2): 0.005757621050373964, ("pole", 3): 0.006600268806294778,
    ("smooth", 0): 0.004041384778493958, ("smooth", 1): 0.004228056649889356,
    ("smooth", 2): 0.005630541399799973,
}


def _data(shape: str, seed: int) -> tuple[np.ndarray, np.ndarray]:
    x = np.linspace(0, 5, 60)
    planted = np.asarray(POLE if shape == "pole" else SMOOTH, float)
    truth = np.asarray(evaluate("InvsPoly", x, planted), float)
    return x, truth + np.random.default_rng(seed).normal(0, 0.01, x.shape)


def _solver(x: np.ndarray, y: np.ndarray, veto: bool):  # type: ignore[no-untyped-def]
    spec = SPECS["InvsPoly"]
    ni = [1, 2, 4, 5, 6]

    def pvec(theta: np.ndarray) -> np.ndarray:
        p = np.zeros(7)
        p[ni] = theta
        return p

    return make_solver(x, y, pvec, np.array([-np.inf, 0.0, -np.inf, -np.inf, -np.inf]),
                       np.full(5, np.inf), [veto], spec.start_ok, _well_conditioned), pvec


@pytest.mark.parametrize("veto", [False, True])
def test_fused_score_equals_the_design_and_lstsq_score(veto: bool) -> None:
    x, y = _data("pole", 0)
    spec = SPECS["InvsPoly"]
    solve, pvec = _solver(x, y, veto)
    rng = np.random.default_rng(5)
    seen = {"scored": 0, "rejected": 0}
    for _ in range(1500):
        theta = np.array([rng.uniform(-1, 6), rng.uniform(-0.2, 6), rng.uniform(-3, 8),
                          rng.uniform(-3, 3), rng.uniform(-3, 3)])
        p = pvec(theta)
        if theta[1] < 0:  # the lower bound on w
            want: tuple[np.ndarray | None, float] = (None, np.inf)
        elif veto and not spec.start_ok(x, p):
            want = (None, np.inf)
        else:
            assert spec.columns is not None
            with np.errstate(all="ignore"):
                _base, cols = spec.columns(x, p)
                a = np.column_stack(cols)
                want = (None, np.inf)
                if np.all(np.isfinite(a)) and _well_conditioned(a):
                    want = tools._linear_solve(a, y)
        with np.errstate(all="ignore"):
            got = solve(theta)
        if want[0] is None:
            assert got[0] is None and got[1] == np.inf
            seen["rejected"] += 1
        else:
            assert got[0] is not None
            np.testing.assert_allclose(got[1], want[1], rtol=1e-8, atol=1e-12)
            np.testing.assert_allclose(got[0], want[0], rtol=1e-6, atol=1e-9)
            seen["scored"] += 1
    assert seen["scored"] > 200 and seen["rejected"] > (200 if veto else 10), seen  # both branches


def test_fused_score_rejects_non_finite_data_and_columns() -> None:
    x, y = _data("pole", 0)
    y_bad = y.copy()
    y_bad[3] = np.nan
    solve, _ = _solver(x, y_bad, False)
    assert solve(np.array([2.5, 1.2, 2.0, -0.4, 0.05])) == (None, np.inf)
    solve, _ = _solver(x, y, False)
    with np.errstate(all="ignore"):
        assert solve(np.array([2.5, 1.2, np.nan, 0.0, 0.0]))[0] is None  # NaN column
        assert solve(np.array([2.5, 1e-200, 2.0, 1.0, 1.0]))[0] is None  # den overflows
        assert solve(np.array([2.5, 1.2, 0.0, 0.0, 0.0]))[0] is None  # constant g: collinear


@pytest.mark.parametrize(("shape", "seed"), sorted(OLD_SSR))
def test_start_is_the_old_searchs_start(shape: str, seed: int) -> None:
    x, y = _data(shape, seed)
    p = build_generic_guesses()["InvsPoly"](x, y)
    assert p is not None
    fit = np.asarray(evaluate("InvsPoly", x, np.asarray(p, float)), float)
    np.testing.assert_allclose(float(np.sum((y - fit) ** 2)), OLD_SSR[shape, seed], rtol=1e-9)


def test_pole_data_start_makes_no_lstsq_call(monkeypatch: pytest.MonkeyPatch) -> None:
    """The old search made one ``lstsq`` per evaluation (~50,000 on this data)."""
    calls = [0]
    real = np.linalg.lstsq

    def counted(*a, **k):  # type: ignore[no-untyped-def]
        calls[0] += 1
        return real(*a, **k)

    monkeypatch.setattr(np.linalg, "lstsq", counted)
    x, y = _data("pole", 0)
    assert build_generic_guesses()["InvsPoly"](x, y) is not None
    assert calls[0] == 0, calls[0]


def test_fused_score_is_several_times_cheaper_than_the_design_path() -> None:
    """A ratio of two loops in one process, so a loaded or slow runner scales both."""
    x, y = _data("pole", 0)
    spec = SPECS["InvsPoly"]
    assert spec.columns is not None
    solve, pvec = _solver(x, y, False)
    rng = np.random.default_rng(1)
    thetas = [np.array([rng.uniform(1, 4), rng.uniform(0.5, 3), rng.uniform(0.1, 3),
                        rng.uniform(-0.2, 0.5), rng.uniform(0, 0.05)]) for _ in range(1500)]

    def design(theta: np.ndarray) -> np.ndarray | None:
        a = np.column_stack(spec.columns(x, pvec(theta))[1])  # type: ignore[misc]
        return a if _well_conditioned(a) else None

    def fused() -> None:
        with np.errstate(all="ignore"):
            for t in thetas:
                solve(t)

    def classic() -> None:
        for t in thetas:
            tools._ssr(design, t, y)

    def best(fn) -> float:  # type: ignore[no-untyped-def]
        out = np.inf
        for _ in range(3):
            t0 = time.perf_counter()
            fn()
            out = min(out, time.perf_counter() - t0)
        return float(out)

    assert best(classic) > 1.5 * best(fused)  # measured ~4x
