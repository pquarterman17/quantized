"""A user-defined (equation) model for the map-stack fit. The oracle is
``scipy.optimize.curve_fit`` with the same function on a few pixels, and the
registry model the equation spells out. The equation goes through the safe
equation parser only (never eval)."""

from __future__ import annotations

import numpy as np
import pytest
from scipy.optimize import curve_fit as scipy_curve_fit

from quantized.calc.fit_equation import EquationSyntaxError
from quantized.calc.map_stack_fit import fit_map_stack, result_maps
from test_calc_map_stack_fit import LAYERS, MODEL, X, _expd, _stack, _truth

EQ = "a*exp(-x/tau)+c"  # parameters in order of first appearance: a, tau, c
PIXELS = [(0, 0), (1, 3), (2, 5), (4, 2)]


def test_equation_fit_equals_per_pixel_scipy_curve_fit() -> None:
    truth = _truth()
    grids = _stack(truth)
    res = fit_map_stack(grids, X, "", equation=EQ)
    assert res.param_names == ["a", "tau", "c"]
    assert res.summary["n_failed"] == 0 and res.summary["n_fitted"] == 30
    z = np.stack([g.z for g in grids])
    for j, i in PIXELS:
        popt, pcov = scipy_curve_fit(_expd, X, z[:, j, i], p0=truth[:, j, i])
        np.testing.assert_allclose(res.params[:, j, i], popt, rtol=1e-4, atol=1e-6)
        se = np.sqrt(np.diag(pcov))
        np.testing.assert_allclose(res.errors[:, j, i], se, rtol=1e-3, atol=1e-6)


def test_equation_fit_equals_the_registry_model_it_spells_out() -> None:
    grids = _stack(_truth())
    eq = fit_map_stack(grids, X, "", equation=EQ)
    reg = fit_map_stack(grids, X, MODEL)
    np.testing.assert_allclose(eq.params, reg.params, rtol=1e-4, atol=1e-6)


def test_held_parameter_and_given_start_and_bounds() -> None:
    truth = _truth()
    grids = _stack(truth)
    res = fit_map_stack(
        grids, X, "", equation=EQ, p0=[None, None, 0.0], fixed=[False, False, True],
        lower=[0.0, 0.1, None], upper=[None, 20.0, None],
    )
    assert res.free == [0, 1]
    z = np.stack([g.z for g in grids])
    j, i = 1, 3
    popt, _ = scipy_curve_fit(
        lambda x, a, tau: _expd(x, a, tau, 0.0), X, z[:, j, i], p0=truth[:2, j, i]
    )
    np.testing.assert_allclose(res.params[:, j, i], popt, rtol=1e-4, atol=1e-6)


def test_result_maps_name_the_equation() -> None:
    res = fit_map_stack(_stack(_truth()), X, "", equation=EQ)
    maps = result_maps(res, [f"L{k}" for k in range(LAYERS)], X, "T")
    assert maps[0][0] == "a" and maps[0][2].metadata["map_op"]["model"] == f"equation: {EQ}"


@pytest.mark.parametrize(
    ("eq", "kw", "msg"),
    [
        ("a*exp(-x/", {}, ""),
        ("__import__('os')", {}, ""),
        ("2*x", {}, "no free parameters"),
        (EQ, {"fixed": [True, False, False]}, "held"),
        (EQ, {"p0": [1.0, 1.0]}, "3 parameters"),
        (EQ, {"lower": [5.0, 0.0, 0.0], "upper": [1.0, 2.0, 2.0]}, "min is above max"),
        (EQ, {"fixed": [True] * 3, "p0": [1.0] * 3}, "every parameter is held"),
    ],
)
def test_bad_equations_refuse_with_the_reason(eq: str, kw: dict, msg: str) -> None:  # type: ignore[type-arg]
    with pytest.raises((ValueError, EquationSyntaxError), match=msg or None):
        fit_map_stack(_stack(_truth()), X, "", equation=eq, **kw)


def test_equation_with_a_registry_model_name_is_refused() -> None:
    with pytest.raises(ValueError, match="either"):
        fit_map_stack(_stack(_truth()), X, MODEL, equation=EQ)


def test_even_parameter_is_reported_positive_like_curve_fit() -> None:
    """``exp(-x**2/w**2)`` is even in ``w``: a start of -1 lands on -w, reported as +w."""
    from quantized.calc.fit_equation import equation_model, positive_even_params
    from test_calc_map_stack_fit import NX, NY, _grid

    eq = "a*exp(-x**2/w**2)+c"
    xs = np.linspace(0.0, 4.0, 12)
    width = 1.4 + 0.1 * np.arange(NY)[:, None] + 0.0 * np.arange(NX)[None, :]
    grids = [_grid(1.2 * np.exp(-(xv**2) / width**2) + 0.2) for xv in xs]
    res = fit_map_stack(grids, xs, "", equation=eq, p0=[None, -1.0, None])
    assert res.param_names == ["a", "w", "c"]
    np.testing.assert_allclose(res.params[1], width, rtol=1e-4)  # positive, and right
    # Same helper, same convention as Curve Fit's /equation/fit (calc.fit_equation).
    fcn, _ = equation_model(eq)
    fake = {"params": np.array([1.0, -1.4, 0.2]), "covar": np.eye(3)}
    assert positive_even_params(fcn, xs, fake) == [1] and fake["params"][1] == 1.4
