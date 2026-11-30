"""Acceptance pass 22, U4: InvsPoly's automatic start took 12.2 s (ExpAssoc2: 0.7 s).

The picker polishes 12 starts twice over, on two grids, and again without the pole veto: ~92,000
variable-projection evaluations for 121 points. A start already at the data's own noise floor
cannot be beaten by another basin (nor 5x by a pole), so the rest are skipped
(``fit_guess_tools.noise_floor_ssr`` / ``varpro(good_enough=...)``). The fit is unchanged: the
start sits in the same basin, and the route's own fit lands on scipy's residual (ratio 1.0).
"""

from __future__ import annotations

import numpy as np
from fastapi.testclient import TestClient
from scipy.optimize import curve_fit

from quantized.app import app
from quantized.calc import fit_guess_tools
from quantized.calc.fit_guess_origin_generic import build_generic_guesses
from quantized.calc.fit_guess_tools import noise_floor_ssr, varpro
from quantized.calc.fit_models import evaluate

client = TestClient(app)
TRUE = [0.1, 5.0, 2.0, 3.0, 1.0, 0.5, 0.2]  # y0, xc, w, A, A1, A2, A3
SIGMA = 0.01


def _data(seed: int = 1313) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    x = np.linspace(0, 10, 121)
    truth = np.asarray(evaluate("InvsPoly", x, np.asarray(TRUE, float)), float)
    return x, truth + np.random.default_rng(seed).normal(0, SIGMA, x.shape), truth


def test_noise_floor_reads_the_noise_not_the_signal() -> None:
    x, y, truth = _data()
    floor = noise_floor_ssr(x, y)
    assert floor is not None
    noise_ssr = float(np.sum((y - truth) ** 2))
    assert 0.7 * noise_ssr < floor < 1.8 * noise_ssr  # slack 1.15 on a robust sigma
    assert noise_floor_ssr(x[:5], y[:5]) is None
    assert noise_floor_ssr(x, np.zeros_like(y)) is None  # no noise to read: no floor


def test_good_enough_skips_the_remaining_starts() -> None:
    x, y, _ = _data()
    calls = {"n": 0}
    real = fit_guess_tools._ssr

    def counting(*args: object, **kwargs: object) -> object:
        calls["n"] += 1
        return real(*args, **kwargs)  # type: ignore[arg-type]

    def design(theta: np.ndarray) -> np.ndarray:
        return np.column_stack([np.ones_like(x), np.exp(-theta[0] * x)])

    grid = [[v] for v in np.linspace(0.1, 2.0, 12)]
    fit_guess_tools._ssr = counting  # type: ignore[assignment]
    try:
        every = varpro(design, y, grid, starts=4)
        full = calls["n"]
        calls["n"] = 0
        early = varpro(design, y, grid, starts=4, good_enough=float("inf"))
        stopped = calls["n"]
    finally:
        fit_guess_tools._ssr = real  # type: ignore[assignment]
    assert every is not None and early is not None
    assert stopped < full  # one start polished instead of four


def test_invspoly_start_is_cheap_and_the_fit_lands_on_scipys_residual() -> None:
    x, y, _ = _data()
    guess = build_generic_guesses()["InvsPoly"]
    calls = {"n": 0}
    real = fit_guess_tools._ssr

    def counting(*args: object, **kwargs: object) -> object:
        calls["n"] += 1
        return real(*args, **kwargs)  # type: ignore[arg-type]

    fit_guess_tools._ssr = counting  # type: ignore[assignment]
    try:
        assert guess(x, y) is not None
    finally:
        fit_guess_tools._ssr = real  # type: ignore[assignment]
    assert calls["n"] < 15_000  # was ~92,000 (12.2 s)

    body = {"model": "InvsPoly", "x": x.tolist(), "y": y.tolist()}  # no p0: the picker's start
    res = client.post("/api/fitting/fit", json=body)
    assert res.status_code == 200, res.text
    params = np.asarray(res.json()["params"], float)
    ours = float(np.sum((y - np.asarray(evaluate("InvsPoly", x, params), float)) ** 2))
    def model(xx: np.ndarray, *p: float) -> np.ndarray:
        return np.asarray(evaluate("InvsPoly", xx, np.asarray(p, float)), float)

    popt, _ = curve_fit(model, x, y, p0=TRUE, maxfev=20000)
    scipy_ssr = float(np.sum((y - np.asarray(evaluate("InvsPoly", x, popt), float)) ** 2))
    np.testing.assert_allclose(ours / scipy_ssr, 1.0, rtol=1e-6)
