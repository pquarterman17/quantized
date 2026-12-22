"""The resolution average is the converged integral, not a coarse sum.

Found 2026-12-22 comparing quantized with refl1d on the same data (nbau PNR, a nickelate film,
ORSO prist5): the old 21 fixed samples per point were up to 5 % off in R at a sharp critical
edge (chi-squared +31 %, fitted values 9.9 sigma away). The oracle is ``_dense_smear``: every
point integrated on its own grid of 300 nodes per sigma.
"""

from __future__ import annotations

import numpy as np
import pytest
from numpy.typing import NDArray

from _dense_smear import dense_smear
from quantized.calc import refl_quad_grid
from quantized.calc.refl_period import parratt_blocks, stack_span
from quantized.calc.refl_spinflip import cross_sections
from quantized.calc.reflectivity import gaussian_smear, parratt_refl

SI = 2.07e-6
TARGET = 1e-4  # worst point, relative to the converged integral


def _film(d: float, sld: float = 4e-6, rough: float = 4.0) -> NDArray[np.float64]:
    return np.array([[0, 0, 0, 0], [d, sld, 0, rough], [0, SI, 0, 3.0]], dtype=float)


def _worst(lay: NDArray[np.float64], q: NDArray[np.float64], sigma: NDArray[np.float64],
           pick: slice | NDArray[np.intp] = slice(None)) -> float:
    got = parratt_refl(q, lay, resolution=sigma)
    idx = np.arange(q.size)[pick]
    want = dense_smear(q[idx], sigma[idx], lambda x: parratt_refl(x, lay), per_sigma=300)
    return float(np.max(np.abs(got[idx] / want - 1.0)))


def _near(q: NDArray[np.float64], at: float, count: int = 14) -> NDArray[np.intp]:
    return np.argsort(np.abs(q - at))[:count]


def test_a_sharp_critical_edge_is_integrated_not_sampled() -> None:
    q = np.linspace(0.005, 0.1, 160)
    sigma = 0.02 * q + 3e-4
    lay = np.array([[0, 0, 0, 0], [40, 9.4e-6, 0, 0], [0, SI, 0, 0]], dtype=float)
    edge = float(2.0 * np.sqrt(4.0 * np.pi * SI))
    assert _worst(lay, q, sigma, _near(q, edge)) < TARGET
    # the old 21 samples were far outside it here, so this is a real change
    old = parratt_refl(q, lay, resolution=sigma, smear_sigmas=5.0)
    want = dense_smear(q[_near(q, edge)], sigma[_near(q, edge)], lambda x: parratt_refl(x, lay),
                       per_sigma=300)
    assert float(np.max(np.abs(old[_near(q, edge)] / want - 1.0))) > 3e-3


def test_a_superlattice_with_narrow_bragg_peaks() -> None:
    rows = [[0, 0, 0, 0]] + [[50, 9.4e-6, 0, 3], [50, -1.9e-6, 0, 3]] * 30 + [[0, SI, 0, 3]]
    lay = np.array(rows, dtype=float)
    q = np.linspace(0.02, 0.2, 200)
    sigma = np.full_like(q, 8e-4)
    assert _worst(lay, q, sigma, slice(None, None, 6)) < TARGET


@pytest.mark.parametrize("thickness,sigma", [(2000.0, 1e-3), (4000.0, 4e-3), (8000.0, 5e-3)])
def test_a_thick_film_whose_fringes_are_finer_than_the_resolution(
        thickness: float, sigma: float) -> None:
    q = np.linspace(0.01, 0.4, 200)
    # (the dense oracle itself is only good to ~1e-3 across the film's own critical edge)
    assert _worst(_film(thickness), q, np.full_like(q, sigma), slice(40, None, 10)) < TARGET


@pytest.mark.parametrize("frac", [1e-4, 0.03, 0.12])
def test_very_narrow_and_very_wide_resolution(frac: float) -> None:
    q = np.linspace(0.01, 0.2, 80)
    assert _worst(_film(300.0), q, frac * q, slice(None, None, 5)) < TARGET


def test_a_resolution_that_changes_from_point_to_point() -> None:
    rng = np.random.default_rng(3)
    q = np.linspace(0.005, 0.2, 200)
    sigma = q * rng.uniform(0.01, 0.1, q.size)
    assert _worst(_film(600.0), q, sigma, slice(None, None, 9)) < TARGET


def test_a_few_points_far_apart() -> None:
    q = np.linspace(0.012, 0.2, 9)
    assert _worst(_film(500.0), q, np.full_like(q, 5e-4)) < TARGET


def test_points_without_a_width_are_the_sharp_curve_and_do_not_disturb_the_others() -> None:
    q = np.linspace(0.005, 0.2, 120)
    sigma = np.where(np.arange(q.size) % 2, 0.0, 1.2e-3)
    lay = _film(500.0)
    got = parratt_refl(q, lay, resolution=sigma)
    sharp = parratt_refl(q, lay)
    np.testing.assert_array_equal(got[sigma == 0], sharp[sigma == 0])
    assert _worst(lay, q, sigma, slice(0, None, 7)) < TARGET


def test_the_result_does_not_depend_on_what_was_computed_before() -> None:
    q = np.linspace(0.005, 0.15, 90)
    lay = _film(250.0)
    refl_quad_grid.clear_plans()
    cold = parratt_refl(q, lay, resolution=0.03)
    warm = parratt_refl(q, lay, resolution=0.03)
    np.testing.assert_array_equal(cold, warm)
    parratt_refl(q[::2], _film(900.0), resolution=0.01)  # something else in between
    np.testing.assert_array_equal(parratt_refl(q, lay, resolution=0.03), cold)


def test_the_curve_is_a_smooth_function_of_a_fitted_value() -> None:
    """A fit differentiates the curve by finite differences: no jumps along a parameter."""
    q = np.linspace(0.005, 0.1, 100)
    sigma = 0.02 * q + 3e-4
    ts = 300.0 * (1.0 + np.arange(41) * 2e-7)  # relative steps far below the fit's own
    curves = np.array([parratt_refl(q, _film(t), resolution=sigma) for t in ts])
    second = np.abs(np.diff(curves, 2, axis=0)) / curves[1:-1]
    first = np.abs(np.diff(curves, axis=0)) / curves[1:]
    assert float(second.max()) < 1e-7 * max(1.0, float(first.max()) / 1e-7)
    assert float(second.max()) < 1e-8


def test_the_spin_matrix_engine_and_repeat_blocks_use_the_same_integral() -> None:
    q = np.linspace(0.01, 0.12, 70)
    sigma = 0.03 * q + 2e-4
    rows = np.array([[0, 0, 0, 0], [60, 9.4e-6, 0, 3], [40, -1.9e-6, 0, 3], [0, SI, 0, 3]],
                    dtype=float)
    m = np.array([0.0, 2e-6, 0.0, 0.0])
    ang = np.array([0.0, 30.0, 0.0, 0.0])
    got = cross_sections(q, rows, m, ang, resolution=sigma)
    idx = np.arange(0, q.size, 6)
    want = dense_smear(q[idx], sigma[idx], lambda x: cross_sections(x, rows, m, ang),
                       per_sigma=300)
    assert float(np.max(np.abs(got[:, idx] / want - 1.0))) < TARGET
    blocks = [(1, 2, 12, None)]
    rep = parratt_blocks(q, rows, blocks, resolution=sigma)
    want_rep = dense_smear(q[idx], sigma[idx], lambda x: parratt_blocks(x, rows, blocks),
                           per_sigma=300)
    assert float(np.max(np.abs(rep[idx] / want_rep - 1.0))) < TARGET
    assert stack_span(rows, blocks) == pytest.approx(60 + 40 + 11 * 100)


def test_the_old_fixed_samples_stay_available_for_the_matlab_golden() -> None:
    q = np.linspace(0.02, 0.2, 30)
    lay = _film(200.0)
    seen: list[int] = []

    def sharp(x: NDArray[np.float64]) -> NDArray[np.float64]:
        seen.append(x.size)
        return parratt_refl(x, lay)

    gaussian_smear(q, 0.02, sharp, smear_sigmas=3.0)
    assert seen == [30 * 21]


def test_fewer_evaluations_than_the_old_21_per_point_on_a_typical_curve() -> None:
    q = np.linspace(0.008, 0.25, 250)
    lay = _film(300.0)
    count: list[int] = []

    def sharp(x: NDArray[np.float64]) -> NDArray[np.float64]:
        count.append(x.size)
        return parratt_refl(x, lay)

    gaussian_smear(q, 0.03 * q + 4e-4, sharp, span=300.0)
    assert sum(count) < 21 * q.size / 2


def test_a_non_finite_q_gives_nan_not_a_crash() -> None:
    q = np.array([0.02, np.nan, 0.05])
    out = parratt_refl(q, _film(100.0), resolution=0.02)
    assert np.isnan(out[1]) or np.isfinite(out).all()


def _random_stack(rng: np.random.Generator, tmax: float) -> NDArray[np.float64]:
    rows = [[0, 0.0, 0, 0]]
    for _ in range(int(rng.integers(1, 5))):
        rows.append([rng.uniform(15, tmax), rng.uniform(-1e-6, 9e-6), -rng.choice([0, 1e-9, 1e-7]),
                     rng.uniform(0, 8)])
    rows.append([0, rng.choice([2.07e-6, 4.5e-6, 6e-6]), 0, rng.uniform(0, 6)])
    return np.array(rows, dtype=float)


def test_random_stacks_thinner_than_1000_angstrom_meet_the_target() -> None:
    """30 random stacks (1-4 layers, SLD -1e-6..9e-6, roughness 0-8, a little absorption)
    with a total thickness under 1000 A: every point within 1e-4 of the converged integral.
    Thicker stacks can hold guided-mode resonances narrower than the grid (the survey in
    ``calc.refl_quad`` header: 1 of 199 stacks under 1000 A miss, 49 % above 5000 A)."""
    rng = np.random.default_rng(101)
    q = np.linspace(0.006, 0.15, 25)
    n = 0
    while n < 30:
        lay = _random_stack(rng, 400.0)
        if lay[1:-1, 0].sum() >= 1000.0:
            continue
        n += 1
        sigma = rng.choice([2e-4, 6e-4]) + q * rng.choice([0.01, 0.03])
        got = parratt_refl(q, lay, resolution=sigma)
        want = dense_smear(q, sigma, lambda x, lay=lay: parratt_refl(x, lay), per_sigma=400)
        assert float(np.max(np.abs(got / want - 1.0))) < 1e-4


def test_the_average_with_a_dense_incident_medium_is_the_converged_integral() -> None:
    """Edges are measured from the incident medium too (calc.refl_edges): shifting every SLD
    by the incident one changes nothing, smeared or not, and the shifted stack is still
    converged against the dense integral."""
    lay = np.array([[0, 2.07e-6, 0, 0], [60, 5.0e-6, 0, 3], [0, 6.36e-6, 0, 2]], dtype=float)
    q = np.linspace(0.004, 0.08, 40)
    sigma = 0.02 * q + 2e-4
    got = parratt_refl(q, lay, resolution=sigma)
    shifted = lay.copy()
    shifted[:, 1] -= 2.07e-6
    np.testing.assert_allclose(parratt_refl(q, shifted, resolution=sigma), got, rtol=1e-8)
    want = dense_smear(q, sigma, lambda x: parratt_refl(x, lay), per_sigma=400)
    assert float(np.max(np.abs(got / want - 1.0))) < 1e-4
