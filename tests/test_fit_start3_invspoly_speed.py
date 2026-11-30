"""Wave 27 invspoly-speed: InvsPoly's start search on noise draws whose floor reads low.

``noise_floor_ssr`` reads sigma from second differences, so on some draws (seed 0 of the smooth
shape: 0.64x the planted residual) a good start never counts as "at the floor". The search then
ran every polish of two grids twice over: about 125,000 start evaluations, 24 to 33 s (#1325).
Two changes end it without changing the answer: a Nelder-Mead polish stops once it has stalled
(``varpro(stall=...)``), and the pole-allowed second pass is skipped for a fit within twice the
floor, which no pole start can beat 5x. The residual is unchanged (checked against the old search
on 144 fits: 48 shapes x 3 seeds, identical to 6 digits). Work is counted in start evaluations,
not seconds, so the pin does not depend on machine load.
"""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient

import quantized.calc.fit_guess_tools as tools
from quantized.app import app
from quantized.calc.fit_guess_tools import varpro
from quantized.calc.fit_models import evaluate

client = TestClient(app)
SMOOTH = [0.2, 2.5, 2.0, 3.0, 0.4, 0.05, 0.01]


def _count_ssr(monkeypatch) -> list[int]:  # type: ignore[no-untyped-def]
    calls = [0]
    real = tools._ssr

    def counted(*a, **k):  # type: ignore[no-untyped-def]
        calls[0] += 1
        return real(*a, **k)

    monkeypatch.setattr(tools, "_ssr", counted)
    return calls


def test_low_floor_draw_is_fast_and_reaches_the_planted_residual(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    x = np.linspace(0, 5, 60)
    truth = np.asarray(evaluate("InvsPoly", x, np.asarray(SMOOTH, float)), float)
    y = truth + np.random.default_rng(0).normal(0, 0.01, x.shape)
    # The premise: the floor reads well below the planted residual on this draw.
    assert tools.noise_floor_ssr(x, y) < 0.7 * float(np.sum((y - truth) ** 2))
    calls = _count_ssr(monkeypatch)
    res = client.post("/api/fitting/fit", json={"model": "InvsPoly", "x": x.tolist(),
                                                "y": y.tolist()})  # no p0: the picker's start
    assert res.status_code == 200, res.text
    fitted = np.asarray(res.json()["yFit"], float)
    assert float(np.sum((y - fitted) ** 2)) <= 1.05 * float(np.sum((y - truth) ** 2))
    assert calls[0] < 40_000, calls[0]  # was ~125,000 (24 to 33 s)


def test_a_stalled_polish_ends_early_with_the_same_residual(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    x = np.linspace(0, 4, 50)
    y = 3.0 * np.exp(-1.3 * x) + np.random.default_rng(3).normal(0, 0.01, x.shape)

    def design(theta: np.ndarray) -> np.ndarray | None:
        return np.exp(-theta[0] * x)[:, None] if theta[0] > 0 else None

    grid = [[k] for k in (0.3, 0.9, 2.5)]
    calls = _count_ssr(monkeypatch)
    full = varpro(design, y, grid, max_iter=600)
    n_full, calls[0] = calls[0], 0
    early = varpro(design, y, grid, max_iter=600, stall=40)
    assert full is not None and early is not None
    assert calls[0] <= n_full
    np.testing.assert_allclose(early[0], full[0], rtol=1e-6)
    np.testing.assert_allclose(early[1], full[1], rtol=1e-6)
