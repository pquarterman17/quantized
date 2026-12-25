"""Automatic fits of ordinary noise-free curves reach the true curve.

Every curve is written out here from the model's published definition and
fitted through ``POST /api/fitting/fit`` without a start, as the Curve Fit
window does. Before the second data-derived start each of these came back as
another curve.
"""

from __future__ import annotations

from typing import Any

import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.api import fit_model
from quantized.app import app
from quantized.calc.fit_autoguess import auto_guess
from quantized.calc.fit_guess_tools import merge_repeated_x

_H = np.linspace(1000.0, 70000.0, 139)
_M = np.linspace(-1.0, 1.0, 201)
_U = np.linspace(0.0, 10.0, 101)
_T = np.linspace(0.3, 10.0, 100)


def _rise(td: float, tau: float) -> Any:
    return np.where(_T < td, 0.0, 1.0 - np.exp(-np.clip(_T - td, 0, None) / tau))


CASES: dict[str, tuple[str, Any, Any]] = {
    "rising exponential decay": ("Exponential Decay", _U, 10.0 - 4.0 * np.exp(-_U / 2.0)),
    "cubic with x near 1e-6": (
        "Cubic", _U * 1e-6,
        0.02 * _U**3 - 0.3 * _U**2 + _U + 4.0),
    "tanh far from zero": ("Tanh", _U + 1000.0, 5.0 * np.tanh(1.5 * (_U - 4.0)) + 1.0),
    "power law y = 0.3 sqrt(x) - 2": (
        "Power Law", np.linspace(1.0, 50.0, 101), 0.3 * np.sqrt(np.linspace(1.0, 50.0, 101)) - 2),
    "tanh loop in tesla": ("Tanh Hysteresis", _M, 800.0 * np.tanh((_M + 0.05) / 0.1)),
    "loop with background": (
        "Two-Component (F+P)", _M, 800.0 * np.tanh((_M - 0.05) / 0.1) + 50.0 * _M),
    "approach to saturation": (
        "Approach to Saturation", np.linspace(5000.0, 50000.0, 91),
        800.0 * (1 - 300.0 / np.linspace(5000.0, 50000.0, 91)
                 - 1e6 / np.linspace(5000.0, 50000.0, 91) ** 2)),
    "stretched rise in the first hundredth": (
        "Stretched Exponential", np.geomspace(1e-3, 1.0, 101),
        10.0 - 1.589 * np.exp(-((np.geomspace(1e-3, 1.0, 101) / 0.01043) ** 0.9747))),
    "Curie-Weiss below theta": (
        "Curie-Weiss", np.linspace(1.0, 4.0, 13), 100.0 / (np.linspace(1.0, 4.0, 13) - 20.0)),
    "sharp Stoner-Wohlfarth loop": (
        "Stoner-Wohlfarth", np.linspace(-1.0, 1.0, 6),
        1e9 * np.tanh((np.linspace(-1, 1, 6) - np.sign(np.linspace(-1, 1, 6)) * 0.49) / 0.036)),
    "two delayed rises": (
        "ExpAssocDelay2", _T,
        0.9253498336311247 + 0.8539902500866545 * _rise(0.8012858880071985, 1.034053648911084)
        + 0.9524062937476994 * _rise(1.18294088395804, 1.0427620139892504)),
}


@pytest.mark.parametrize("case", CASES)
def test_automatic_fit_recovers_the_curve(case: str) -> None:
    model, x, y = CASES[case]
    client = TestClient(app)
    reply = client.post("/api/fitting/fit", json={"model": model, "x": x.tolist(), "y": y.tolist()})
    assert reply.status_code == 200, reply.text
    fitted = np.asarray(reply.json()["yFit"], dtype=float)
    assert np.max(np.abs(fitted - y)) <= 0.01 * np.ptp(y)
    script = fit_model(model, x, y)
    assert np.max(np.abs(script["yFit"] - y)) <= 0.01 * np.ptp(y)


def test_a_typed_start_is_kept_but_flagged_when_the_data_start_fits_far_better() -> None:
    model, x, y = CASES["rising exponential decay"]
    r = fit_model(model, x, y, p0=[6.0, 0.003, 4.0])
    assert r["exitFlag"] == 0


DIRECT = {
    "ExpAssocDelay1": (
        _T, [1.4448657636741427, 0.7306001370524495, 0.6076254244619016, 0.6553442444868351],
        lambda x, td, yb, a, tau: yb + a * np.where(
            x < td, 0.0, 1.0 - np.exp(-np.clip(x - td, 0, None) / tau))),
    "SawtoothWave": (
        _T, [0.8901025424797729, 0.7967380962203627, 0.8695418816623142, 1.0622048812183438],
        lambda x, x0, y0, a, t: y0 + a * np.mod(x - x0, t) / t),
    "Approach to Saturation": (
        _H, [800.0, 200.0, 5e5, 1e-3],
        lambda h, ms, a, b, chi: ms * (1 - a / h - b / h**2) + chi * h),
}


@pytest.mark.parametrize("model", DIRECT)
def test_direct_start_reaches_a_kinked_or_unguessed_curve(model: str) -> None:
    x, truth, formula = DIRECT[model]
    y = formula(x, *truth)
    guess = auto_guess(model, x, y)
    assert np.max(np.abs(formula(x, *guess) - y)) <= 0.01 * np.ptp(y)


def test_a_converged_fit_is_not_traded_for_a_runaway_one() -> None:
    """Data the model does not describe (a sloping baseline under one
    exponential): the second start lowered the residual by running A and C to
    +-1e9."""
    rng = np.random.default_rng(42)
    n = int(rng.integers(30, 200))
    x = np.linspace(0, 10, n)
    noise = rng.choice([0.005, 0.03, 0.1])
    rng.uniform(size=4)  # the draws this data set was found with
    y = np.exp(-x / 2) + rng.uniform(0, 0.1) * x + rng.normal(0, noise, n)
    r = fit_model("Exponential Decay", x, y)
    assert r["exitFlag"] != 0
    assert max(abs(v) for v in r["params"]) < 100


def _two_sweeps(n: int, start: float, stop: float, wobble: float) -> Any:
    """x of a down sweep and the up sweep back, each reading a little off its set point."""
    g = np.linspace(start, stop, n)
    return np.r_[g, g[::-1]] + wobble * np.sin(1.7 * np.arange(2 * n))


@pytest.mark.parametrize(
    ("model", "formula", "slope"),
    [("Tanh", np.tanh, 0.187), ("Logistic", lambda u: 1.0 / (1.0 + np.exp(-u)), 0.247)],
)
def test_two_sweeps_with_hysteresis_are_not_fitted_as_a_step(
    model: str, formula: Any, slope: float
) -> None:
    """Cooling and warming 6 K apart: sorted by x the branches interleave, and the
    steepest pair of neighbours (one from each) started the fit on a step, where it stayed.
    ``slope`` is scipy's least-squares answer."""
    x = _two_sweeps(81, 300.0, 50.0, 0.03)
    y = 2.0 + formula(0.28 * (x - np.repeat([172.0, 178.0], 81)))
    r = fit_model(model, x, y)
    assert r["exitFlag"] == 1
    assert r["params"][1] == pytest.approx(slope, rel=0.01)


@pytest.mark.parametrize("seed", range(3))
def test_langevin_on_a_whole_field_loop_is_not_a_step(seed: int) -> None:
    """Both branches at the same fields: the first two sorted rows share one x."""
    n = 41
    h = _two_sweeps(n, 7e4, -7e4, 0.0)
    t = (h - np.repeat([-6.9e3, 6.9e3], n)) / 3350.0
    noise = np.random.default_rng(seed).normal(size=2 * n)
    m = 1e-3 * (1.0 / np.tanh(t) - 1.0 / t + 0.005 * noise)
    r = fit_model("Langevin", h, m)
    assert r["exitFlag"] == 1 and r["R2"] > 0.95  # a step reaches 0.90
    assert 4500 < r["params"][1] < 5700


def test_only_repeated_readings_are_merged_for_a_start() -> None:
    for x in (_U, np.geomspace(1.0, 1000.0, 31), np.linspace(0.0, 1.0, 3)):
        got = merge_repeated_x(x, x**2)
        assert got[0] is x  # evenly or logarithmically spaced: untouched
    x = np.sort(_two_sweeps(21, 10.0, 0.0, 0.01))
    mx, my = merge_repeated_x(x, 3.0 * x)
    np.testing.assert_allclose(mx, np.linspace(0.0, 10.0, 21), atol=0.02)
    np.testing.assert_allclose(my, 3.0 * mx, atol=1e-12)


@pytest.mark.parametrize("seed", [1, 14, 22])
def test_sawtooth_on_uneven_x_finds_its_period(seed: int) -> None:
    """A reset hidden in a gap between readings was not counted, and the period came out
    1.0 to 1.2 instead of 1.43 (R² below 0.1, converged)."""
    x = np.sort(np.random.default_rng(seed).uniform(0.0, 10.0, 80))
    y = np.mod(x - 0.3, 1.43)
    r = fit_model("SawtoothWave", x, y)
    assert r["params"][3] == pytest.approx(1.43, rel=1e-6)
    assert np.max(np.abs(r["yFit"] - y)) <= 1e-6


def test_sawtooth_start_has_no_step_of_its_scan_left() -> None:
    x = np.linspace(0.0, 10.0, 80)
    y = 2.0 + 0.5 * np.mod(x - 0.3, 1.43)
    guess = auto_guess("SawtoothWave", x, y)
    assert guess[3] == pytest.approx(1.43, rel=1e-9)
