"""Special fits must not depend on the data's magnitude or x offset.

Reference: affine equivariance. Scaling or shifting x / y must scale or shift
the fitted coefficients by exactly the same factor; the unit-scale answer is
checked against an independent solution where one is cheap.
"""

from __future__ import annotations

from itertools import combinations

import numpy as np
import pytest
from numpy.typing import NDArray
from scipy.stats import norm

from quantized.calc.fit_convolve import convolution_fit, convolve_model
from quantized.calc.fit_implicit import fit_ellipse
from quantized.calc.fit_piecewise import piecewise_fit
from quantized.calc.fit_quantile import quantile_fit
from quantized.calc.fit_robust import bisquare_irls, robust_curve_fit

F64 = NDArray[np.float64]


def _line_data() -> tuple[F64, F64]:
    rng = np.random.default_rng(0)
    x = np.linspace(0.0, 10.0, 41)
    y = 2.0 + 1.5 * x + rng.normal(size=41) * 0.2
    y[5] += 20.0
    y[30] -= 15.0
    return x, y


def _median_line_by_enumeration(x: F64, y: F64) -> tuple[float, float]:
    """L1 line: the optimum passes through two data points; try every pair."""
    best = (np.inf, 0.0, 0.0)
    for i, j in combinations(range(x.size), 2):
        b = (y[j] - y[i]) / (x[j] - x[i])
        a = y[i] - b * x[i]
        cost = float(np.sum(np.abs(y - a - b * x)))
        if cost < best[0]:
            best = (cost, a, b)
    return best[1], best[2]


@pytest.mark.parametrize(("sx", "sy"), [(1, 1e-9), (1, 1e-13), (1, 1e9), (1e-12, 1), (1e9, 1)])
def test_quantile_is_scale_equivariant(sx: float, sy: float) -> None:
    x, y = _line_data()
    a, b = _median_line_by_enumeration(x, y)
    ref = quantile_fit(x, y)
    got = quantile_fit(x * sx, y * sy)
    assert got["coefficients"] == pytest.approx([a * sy, b * sy / sx], rel=1e-9, abs=0.0)
    assert got["errors"] == pytest.approx(ref["errors"] * [sy, sy / sx], rel=1e-7, abs=0.0)


def test_quantile_polynomial_with_offset_x() -> None:
    x, y = _line_data()
    ref = quantile_fit(x, y, tau=0.5, degree=3)
    got = quantile_fit(x + 1000.0, y, tau=0.5, degree=3)  # used to refuse: "rank deficient"
    assert got["yFit"] == pytest.approx(ref["yFit"], rel=1e-7)


def _line(x: F64, p: F64) -> F64:
    return np.asarray(p[0] + p[1] * x, dtype=float)


@pytest.mark.parametrize("sy", [1e-9, 1e-13, 1e9])
@pytest.mark.parametrize("loss", ["linear", "soft_l1", "cauchy"])
def test_robust_loss_fit_is_scale_equivariant(sy: float, loss: str) -> None:
    x, y = _line_data()
    ref = robust_curve_fit(x, y, _line, [1.0, 1.0], loss=loss)
    got = robust_curve_fit(x, y * sy, _line, [sy, sy], loss=loss)
    assert got["params"] == pytest.approx(ref["params"] * sy, rel=1e-6, abs=0.0)
    assert got["errors"] == pytest.approx(ref["errors"] * sy, rel=1e-5, abs=0.0)
    assert got["fScale"] == pytest.approx(ref["fScale"] * sy, rel=1e-4, abs=0.0)  # _SCALE_RTOL
    if loss == "linear":  # independent: ordinary least squares
        assert got["params"] == pytest.approx(np.polyfit(x, y, 1)[::-1] * sy, rel=1e-6, abs=0.0)


def test_robust_explicit_f_scale_is_in_data_units() -> None:
    x, y = _line_data()
    ref = robust_curve_fit(x, y, _line, [1.0, 1.0], loss="huber", f_scale=0.3)
    got = robust_curve_fit(x, y * 1e-9, _line, [1e-9, 1e-9], loss="huber", f_scale=0.3e-9)
    assert got["params"] == pytest.approx(ref["params"] * 1e-9, rel=1e-6, abs=0.0)
    assert got["fScale"] == pytest.approx(0.3e-9, rel=1e-12, abs=0.0)


@pytest.mark.parametrize(("sx", "sy"), [(1, 1e-9), (1, 1e-13), (1, 1e9), (1e-12, 1), (1e9, 1)])
def test_bisquare_is_scale_equivariant(sx: float, sy: float) -> None:
    x, y = _line_data()
    ref = bisquare_irls(x, y)
    got = bisquare_irls(x * sx, y * sy)  # y * 1e-13 used to be refused, 1e-9 stopped early
    k = np.array([sy, sy / sx])
    assert got["coefficients"] == pytest.approx(ref["coefficients"] * k, rel=1e-9, abs=0.0)
    assert got["errors"] == pytest.approx(ref["errors"] * k, rel=1e-9, abs=0.0)
    assert got["scale"] == pytest.approx(ref["scale"] * sy, rel=1e-9, abs=0.0)
    # Independent: the estimating equations of Tukey's biweight at the solution.
    z = (y - got["yFit"] / sy) / (got["scale"] / sy)
    psi = np.where(np.abs(z) <= 4.685, z * (1 - (z / 4.685) ** 2) ** 2, 0.0)
    assert [float(np.sum(psi)), float(np.sum(psi * x))] == pytest.approx([0, 0], abs=1e-6)


def test_bisquare_polynomial_with_offset_x_and_exact_data() -> None:
    x, y = _line_data()
    ref = bisquare_irls(x, y, 3)
    got = bisquare_irls(x + 1.7e9, y, 3)  # time stamps: used to refuse "rank deficient"
    assert got["yFit"] == pytest.approx(ref["yFit"], rel=1e-6)
    with pytest.raises(ValueError, match="residual scale is zero"):
        bisquare_irls(x, 1e6 + 3.0 * x)


@pytest.mark.parametrize(
    ("sx", "dx", "sy"), [(1, 0, 1e-9), (1, 0, 1e9), (1, 1.7e9, 1), (1e-9, 0, 1)]
)
def test_piecewise_is_affine_equivariant(sx: float, dx: float, sy: float) -> None:
    rng = np.random.default_rng(1)
    x = np.linspace(0.0, 10.0, 41)
    y = np.where(x < 6.3, 1 + 2 * x, 1 + 2 * 6.3 - (x - 6.3)) + rng.normal(size=41) * 0.02
    got = piecewise_fit(x * sx + dx, y * sy)
    bp, (s1, s2) = got["breakpoints"][0], got["slopes"]
    assert (bp["value"] - dx) / sx == pytest.approx(6.3, abs=0.02)
    assert [s1["slope"] * sx / sy, s2["slope"] * sx / sy] == pytest.approx([2, -1], abs=0.02)
    ref = piecewise_fit(x, y)
    assert bp["se"] / sx == pytest.approx(ref["breakpoints"][0]["se"], rel=1e-4)
    assert s2["se"] * sx / sy == pytest.approx(ref["slopes"][1]["se"], rel=1e-4)
    assert got["sigma"] / sy == pytest.approx(ref["sigma"], rel=1e-6)
    assert got["yFit"] / sy == pytest.approx(ref["yFit"], rel=1e-6)
    if dx == 0:
        assert got["intercept"] / sy == pytest.approx(ref["intercept"], rel=1e-6)
        assert got["interceptSe"] / sy == pytest.approx(ref["interceptSe"], rel=1e-4)


def _gauss(x: F64, p: F64) -> F64:
    return np.asarray(p[0] * np.exp(-0.5 * ((x - p[1]) / p[2]) ** 2), dtype=float)


@pytest.mark.parametrize("sy", [1e-13, 1e9])
def test_convolution_fit_is_scale_equivariant(sy: float) -> None:
    rng = np.random.default_rng(2)
    x = np.linspace(0.0, 10.0, 101)
    # Gaussian * Gaussian is analytic: widths add in quadrature, area is kept.
    y = _gauss(x, np.array([5 * 0.8 / np.hypot(0.8, 0.5), 4.2, np.hypot(0.8, 0.5)]))
    y = y + rng.normal(size=x.size) * 0.02
    ref = convolution_fit(x, y, _gauss, [4.0, 4.0, 1.0], sigma=0.5)
    got = convolution_fit(x, y * sy, _gauss, [4.0 * sy, 4.0, 1.0], sigma=0.5)
    k = np.array([sy, 1.0, 1.0])
    assert got["params"] / k == pytest.approx([5, 4.2, 0.8], abs=0.03)
    assert got["params"] == pytest.approx(ref["params"] * k, rel=1e-6, abs=0.0)
    assert got["errors"] == pytest.approx(ref["errors"] * k, rel=1e-5, abs=0.0)


@pytest.mark.parametrize(("s", "off"), [(1e-13, 0.0), (1e9, 0.0), (1.0, 1e8)])
def test_geometric_ellipse_is_similarity_equivariant(s: float, off: float) -> None:
    rng = np.random.default_rng(3)
    # Part of an ellipse with noise: the algebraic start is visibly biased here.
    t = np.linspace(0.0, 3.8, 30)
    x = 1 + 3 * np.cos(t) + rng.normal(size=30) * 0.1
    y = 2 + 1 * np.sin(t) + rng.normal(size=30) * 0.1
    ref = fit_ellipse(x, y)
    got = fit_ellipse(x * s + off, y * s + off)
    assert abs(ref["semi_major"] - ref["algebraic"]["semi_major"]) > 1e-3
    for key in ("semi_major", "semi_minor", "semi_major_se", "semi_minor_se", "rms"):
        assert got[key] / s == pytest.approx(ref[key], rel=1e-5, abs=0.0), key
    assert (got["center_x"] - off) / s == pytest.approx(ref["center_x"], rel=1e-5)
    assert got["angle_deg_se"] == pytest.approx(ref["angle_deg_se"], rel=1e-5)


@pytest.mark.parametrize("centre", [5.0, 5.037, 4.9941])
def test_measured_resolution_does_not_shift_the_peak(centre: float) -> None:
    x = np.linspace(0.0, 10.0, 101)
    res = np.exp(-0.5 * ((x - centre) / 0.5) ** 2)
    out = convolve_model(_gauss, x, [1.0, 4.2, 0.8], resolution=res)
    # A symmetric profile keeps the peak's centroid wherever its own centre is.
    assert float((out * x).sum() / out.sum()) == pytest.approx(4.2, abs=5e-5)


def test_piecewise_never_reports_a_segment_without_data() -> None:
    rng = np.random.default_rng(5)
    for i in range(30):
        k, n = 1 + i % 3, int(rng.integers(12, 40))
        x = np.sort(rng.uniform(0, 10, n))
        y = rng.normal(size=n) + rng.choice([0, 1]) * x
        got = piecewise_fit(x, y, k)
        for seg in got["slopes"]:
            held = int(np.sum((x >= seg["xStart"] - 1e-8) & (x <= seg["xEnd"] + 1e-8)))
            assert held >= 2, (i, seg)


def test_piecewise_refuses_fixed_breakpoints_with_no_data_between_them() -> None:
    x = np.linspace(0.0, 10.0, 21)  # nothing strictly between 5.2 and 5.4
    with pytest.raises(ValueError, match="fewer than 2 distinct x"):
        piecewise_fit(x, x, 2, [5.2, 5.4])


@pytest.mark.parametrize("tau", [0.25, 0.75])
def test_quantile_errors_count_the_interpolated_points_as_zero_residuals(tau: float) -> None:
    """Powell sandwich from the definition, at the vertex found by enumeration.

    The two interpolated points have residual exactly 0 (the ``1 - tau`` side);
    read as rounding noise their sign, and so the errors, were arbitrary.
    """
    rng = np.random.default_rng(7)
    x = np.sort(rng.uniform(-5, 20, 31))
    y = 1 + 0.7 * x + rng.normal(size=31) * 0.5
    fits = []
    for i, j in combinations(range(31), 2):
        b = (y[j] - y[i]) / (x[j] - x[i])
        r = y - (y[i] - b * x[i]) - b * x
        r[[i, j]] = 0.0
        fits.append((float(np.sum(r * (tau - (r < 0)))), r))
    e = min(fits, key=lambda f: f[0])[1]
    n, z = 31, norm.ppf(tau)
    bw = n ** (-1 / 3) * norm.ppf(0.975) ** (2 / 3)
    bw *= (1.5 * norm.pdf(z) ** 2 / (2 * z**2 + 1)) ** (1 / 3)
    iqr = np.subtract(*np.percentile(e, [75, 25]))
    h = min(np.std(y), iqr / 1.34) * (norm.ppf(tau + bw) - norm.ppf(tau - bw))
    f0 = np.sum(0.75 * np.clip(1 - (e / h) ** 2, 0, None)) / (n * h)
    d = np.where(e > 0, (tau / f0) ** 2, ((1 - tau) / f0) ** 2)
    design = np.column_stack([np.ones(n), x])
    bread = np.linalg.inv(design.T @ design)
    cov = bread @ (design.T * d) @ design @ bread
    assert quantile_fit(x, y, tau)["errors"] == pytest.approx(np.sqrt(np.diag(cov)), rel=1e-8)


@pytest.mark.parametrize("spike", [1e6, 1e8])
def test_quantile_line_ignores_the_size_of_one_outlier(spike: float) -> None:
    """The median line depends on which side an outlier is, not on how far:
    scaling by the range pushed the real scatter below the solver's tolerance."""
    x = np.linspace(0, 10, 50)
    y = 1 + 2 * x + np.random.default_rng(0).normal(0, 0.01, 50)
    near, far = y.copy(), y.copy()
    near[7], far[7] = 30.0, spike
    a = quantile_fit(x, near, 0.5)["coefficients"]
    b = quantile_fit(x, far, 0.5)["coefficients"]
    np.testing.assert_allclose(b, a, rtol=1e-8)


def test_piecewise_reaches_the_admissible_optimum() -> None:
    """Refinements that emptied a segment were dropped whole, leaving a grid
    point 3 % above the best placement."""
    rng = np.random.default_rng(7)
    x = np.sort(rng.uniform(0, 10, 60))
    y = np.where(x < 4, x, 4 + 3 * (x - 4)) + rng.normal(0, 0.3, 60)
    assert piecewise_fit(x, y, n_breakpoints=3)["rss"] < 3.48  # was 3.60; exhaustive search: 3.354


def test_piecewise_search_buys_no_needle_between_jittered_repeats_of_one_x() -> None:
    """Up and down sweeps with read-back jitter: the extra search lowered the
    residual with a segment of slope -1.3e5 between two values 1e-5 apart."""
    rng = np.random.default_rng(7)
    base = np.linspace(0, 10, 30)
    x = np.concatenate([base, base + rng.normal(0, 1e-5, 30)])
    y = np.where(x < 4, x, 4 + 3 * (x - 4)) + rng.normal(0, 0.3, 60)
    assert max(abs(s["slope"]) for s in piecewise_fit(x, y, n_breakpoints=2)["slopes"]) < 10


def test_piecewise_reads_a_log_spaced_x() -> None:
    x = np.logspace(0, 6, 200)
    y = np.where(x < 30, x, 30 + 3 * (x - 30))
    fit = piecewise_fit(x, y, n_breakpoints=1)
    assert fit["breakpoints"][0]["value"] == pytest.approx(30, rel=1e-6)


@pytest.mark.parametrize("loss", ["linear", "soft_l1", "cauchy"])
@pytest.mark.parametrize("sy", [1e9, 1e13])
def test_robust_loss_fit_of_large_y_leaves_a_start_of_zero(sy: float, loss: str) -> None:
    """The solver's difference step from 0 is 1.5e-8 whatever the data: lost in y of
    1e9, it left the intercept at 0 and called the fit successful."""
    x, y = _line_data()

    def line(xx: F64, p: F64) -> F64:
        return np.asarray(p[0] * xx + p[1])

    ref = robust_curve_fit(x, y, line, [1.0, 0.0], loss=loss)
    got = robust_curve_fit(x, y * sy, line, [sy, 0.0], loss=loss)
    assert ref["params"] == pytest.approx(
        [1.5, 2.0] if loss == "cauchy" else ref["params"], abs=0.2)
    assert got["params"] == pytest.approx(ref["params"] * sy, rel=1e-5)
    assert got["errors"] == pytest.approx(ref["errors"] * sy, rel=1e-4)
