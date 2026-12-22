"""``calc.refl_smear.smear_linear``: the curve joined by straight lines between the data points,
averaged over a Gaussian at each point (refl1d's way). The integral is checked against
``scipy.integrate.quad`` segment by segment, and against exact answers (a straight line, a
constant, width 0); the refl1d agreement itself is in ``test_refl_instrument.py``."""

from __future__ import annotations

import math

import numpy as np
from scipy.integrate import quad

from quantized.calc import refl_smear
from quantized.calc.refl_smear import smear_linear


def _quad(x: np.ndarray, y: np.ndarray, c: float, s: float) -> float:
    lim = s * math.sqrt(2 * 6.90775527898213703123)
    first = max(int(np.searchsorted(x, c - lim, side="right")) - 1, 0)
    last = min(int(np.searchsorted(x, c + lim, side="left")), x.size - 1)
    pdf = lambda z: math.exp(-0.5 * ((z - c) / s) ** 2)  # noqa: E731
    num = den = 0.0
    for j in range(first, last):
        a, b = float(x[j]), float(x[j + 1])
        f = lambda z, j=j: (y[j] + (y[j + 1] - y[j]) * (z - x[j]) / (x[j + 1] - x[j])) * pdf(z)  # noqa: E731
        num += quad(f, a, b, epsabs=1e-13, epsrel=1e-13)[0]
        den += quad(pdf, a, b, epsabs=1e-13, epsrel=1e-13)[0]
    return num / den


def test_it_equals_the_numerical_integral_of_the_lines() -> None:
    rng = np.random.default_rng(3)
    x = np.sort(rng.uniform(0.0, 1.0, 60))
    x = x[np.r_[True, np.diff(x) > 1e-4]]
    y = np.exp(-5 * x) * (1.2 + np.sin(60 * x))
    c = rng.uniform(x[0], x[-1], 25)
    s = rng.uniform(0.002, 0.08, 25)
    got = smear_linear(x, y, c, s)
    ref = [_quad(x, y, ci, si) for ci, si in zip(c, s, strict=True)]
    np.testing.assert_allclose(got, ref, rtol=1e-9, atol=1e-13)


def test_several_curves_at_once_and_in_chunks() -> None:
    x = np.linspace(0.0, 1.0, 80)
    y = np.vstack([np.sin(9 * x), np.cos(5 * x), x**2])
    c = np.linspace(0.05, 0.95, 31)
    s = np.full(31, 0.02)
    whole = smear_linear(x, y, c, s)
    assert whole.shape == (3, 31)
    refl_smear.CHUNK_CELLS = 200  # a few points per chunk
    try:
        np.testing.assert_allclose(smear_linear(x, y, c, s), whole, rtol=1e-13, atol=1e-15)
    finally:
        refl_smear.CHUNK_CELLS = 2_000_000
    np.testing.assert_allclose(whole[1], smear_linear(x, y[1], c, s), rtol=0, atol=0)


def test_exact_answers() -> None:
    x = np.linspace(0.0, 2.0, 41)
    c = np.linspace(0.5, 1.5, 9)  # far enough from the ends for the cut-off to be symmetric
    s = np.full(9, 0.05)
    np.testing.assert_allclose(smear_linear(x, 3.0 * x + 1.0, c, s), 3.0 * c + 1.0, rtol=1e-12)
    np.testing.assert_allclose(smear_linear(x, np.full(41, 7.0), c, s), 7.0, rtol=1e-13)
    np.testing.assert_array_equal(smear_linear(x, x**2, c, np.zeros(9)), np.interp(c, x, x**2))
    # width 0 reads the line at the centre
    np.testing.assert_allclose(smear_linear(x, 2.0 * x, c, np.zeros(9)), 2.0 * c, rtol=1e-13)


def test_at_the_end_of_the_data_the_average_is_over_what_exists() -> None:
    """Outside the data there is no curve, so the area of the Gaussian that is there is the
    whole weight (refl1d normalises the same way): a constant stays constant at the end."""
    x = np.linspace(0.0, 1.0, 30)
    out = smear_linear(x, np.full(30, 2.5), np.array([0.0, 1.0, 0.5]), np.full(3, 0.1))
    np.testing.assert_allclose(out, 2.5, rtol=1e-13)
