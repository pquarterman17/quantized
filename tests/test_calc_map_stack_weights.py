"""Weighted per-pixel stack fit: the oracle is ``scipy.optimize.curve_fit`` with
``sigma`` (default ``absolute_sigma=False``) run pixel by pixel on the same stack.
Weighting is opt-in; an unusable error fails its pixel instead of vanishing."""

from __future__ import annotations

import numpy as np
import pytest
from scipy.optimize import curve_fit as scipy_curve_fit

from quantized.calc.map_stack_fit import fit_map_stack
from quantized.calc.map_stack_weights import check_weight_grids
from test_calc_map_stack_fit import LAYERS, MODEL, NX, NY, X, _expd, _grid, _stack, _truth

PIXELS = [(0, 0), (1, 3), (2, 5), (4, 2)]


def _sigma_maps(seed: int = 21) -> list[np.ndarray]:
    """Very unequal per-layer, per-pixel errors, so weighting visibly changes the fit."""
    rng = np.random.default_rng(seed)
    return [0.005 + 0.3 * rng.random((NY, NX)) * (k / LAYERS) for k in range(LAYERS)]


def _noisy(truth: np.ndarray, sig: list[np.ndarray]) -> list:
    rng = np.random.default_rng(31)
    out = []
    for xv, s in zip(X, sig, strict=True):
        z = truth[0] * np.exp(-xv / truth[1]) + truth[2] + rng.normal(0, 1.0, (NY, NX)) * s
        out.append(_grid(z))
    return out


def _scipy(z: np.ndarray, s: np.ndarray, j: int, i: int, p0: np.ndarray):
    return scipy_curve_fit(_expd, X, z[:, j, i], p0=p0[:, j, i], sigma=s[:, j, i])


def test_sigma_maps_match_scipy_curve_fit_with_sigma() -> None:
    truth = _truth()
    sig = _sigma_maps()
    grids = _noisy(truth, sig)
    res = fit_map_stack(
        grids, X, MODEL, weight_mode="sigma", error_grids=[_grid(s) for s in sig]
    )
    assert res.summary["weighting"] == "sigma" and res.summary["n_failed"] == 0
    z = np.stack([g.z for g in grids])
    s = np.stack(sig)
    for j, i in PIXELS:
        popt, pcov = _scipy(z, s, j, i, truth)
        np.testing.assert_allclose(res.params[:, j, i], popt, rtol=1e-4, atol=1e-6)
        np.testing.assert_allclose(
            res.errors[:, j, i], np.sqrt(np.diag(pcov)), rtol=1e-3, atol=1e-6
        )
        chi = float(np.sum(((z[:, j, i] - _expd(X, *popt)) / s[:, j, i]) ** 2) / (LAYERS - 3))
        np.testing.assert_allclose(res.chisq_red[j, i], chi, rtol=1e-3)
    # and it is a different answer from the unweighted fit
    flat = fit_map_stack(grids, X, MODEL)
    assert not np.allclose(flat.params[:, 1, 3], res.params[:, 1, 3], rtol=1e-4)


def test_inverse_variance_maps_equal_the_sigma_run() -> None:
    truth = _truth()
    sig = _sigma_maps()
    grids = _noisy(truth, sig)
    a = fit_map_stack(grids, X, MODEL, weight_mode="sigma", error_grids=[_grid(s) for s in sig])
    b = fit_map_stack(
        grids, X, MODEL, weight_mode="inv_var", error_grids=[_grid(1.0 / s**2) for s in sig]
    )
    np.testing.assert_allclose(b.params, a.params, rtol=1e-9)
    np.testing.assert_allclose(b.errors, a.errors, rtol=1e-9)


def test_default_is_unweighted_and_unchanged() -> None:
    grids = _stack(_truth())
    plain = fit_map_stack(grids, X, MODEL)
    none = fit_map_stack(grids, X, MODEL, weight_mode="none")
    np.testing.assert_array_equal(plain.params, none.params)
    assert plain.summary["weighting"] == "none"


@pytest.mark.parametrize("bad", [0.0, -1.0, np.nan, np.inf])
def test_an_unusable_error_fails_its_pixel_only(bad: float) -> None:
    truth = _truth()
    sig = _sigma_maps()
    grids = _noisy(truth, sig)
    sig[3][2, 2] = bad
    res = fit_map_stack(grids, X, MODEL, weight_mode="sigma", error_grids=[_grid(s) for s in sig])
    assert res.summary["n_failed"] == 1
    assert res.summary["failures"][0]["first_pixel"] == {"row": 2, "col": 2}
    assert "error" in res.summary["failures"][0]["reason"]
    for arr in (*res.params, *res.errors, res.chisq_red, res.converged):
        assert np.isnan(arr[2, 2]) and np.isfinite(arr[0, 0])


def test_a_non_finite_value_drops_its_layer_whatever_its_error() -> None:
    truth = _truth()
    sig = _sigma_maps()
    grids = _noisy(truth, sig)
    grids[4].z[1, 1] = np.nan
    sig[4][1, 1] = np.nan  # a masked layer: no value, no error
    res = fit_map_stack(grids, X, MODEL, weight_mode="sigma", error_grids=[_grid(s) for s in sig])
    assert res.summary["n_failed"] == 0
    keep = np.arange(LAYERS) != 4
    z = np.stack([g.z for g in grids])
    popt, _ = scipy_curve_fit(
        _expd, X[keep], z[keep, 1, 1], p0=truth[:, 1, 1], sigma=np.stack(sig)[keep, 1, 1]
    )
    np.testing.assert_allclose(res.params[:, 1, 1], popt, rtol=1e-4, atol=1e-6)


def test_error_maps_are_checked() -> None:
    g = _stack(_truth())
    e = [_grid(np.full((NY, NX), 0.1)) for _ in g]
    with pytest.raises(ValueError, match="needs one error map per layer"):
        check_weight_grids(g, None, "sigma")
    with pytest.raises(ValueError, match="error maps were given"):
        check_weight_grids(g, e, "none")
    with pytest.raises(ValueError, match="weight_mode"):
        check_weight_grids(g, e, "mystery")
    with pytest.raises(ValueError, match="need"):
        check_weight_grids(g, e[:-1], "sigma")
    shifted = [*e[:-1], _grid(np.full((NY, NX), 0.1), x=e[0].x + 0.5)]
    with pytest.raises(ValueError, match="different grid"):
        check_weight_grids(g, shifted, "sigma")
    small = [*e[:-1], _grid(np.full((NY - 1, NX), 0.1), y=e[0].y[:-1])]
    with pytest.raises(ValueError, match="different grid"):
        check_weight_grids(g, small, "sigma")
