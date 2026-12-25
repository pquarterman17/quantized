"""The solver extras give the same answer whatever the size of the numbers.

References are the analytic minima and roots of the expressions themselves.
"""

from __future__ import annotations

import math

import pytest

from quantized.calc.math_constrained import minimize_constrained
from quantized.calc.math_solve import optimize_box, solve_root
from quantized.calc.math_system import solve_system


@pytest.mark.parametrize(
    ("expr", "hi", "at"),
    [
        ("1e-12*(x - 0.9)^2", 1.0, 0.9),
        ("(x - 3e-10)^2", 1e-9, 3e-10),
        ("1e-20*(x - 300)^2", 1000.0, 300.0),
    ],
)
def test_box_minimum_of_a_small_magnitude_problem(expr: str, hi: float, at: float) -> None:
    res = optimize_box(expr, {"x": (0.0, hi)})
    assert res.point[0] == pytest.approx(at, abs=1e-6 * hi)


@pytest.mark.parametrize("method", ["SLSQP", "trust-constr"])
def test_constrained_minimum_of_a_small_magnitude_objective(method: str) -> None:
    # the projection of (2, 2) onto x + y <= 2 is (1, 1), whatever multiplies the distance
    res = minimize_constrained(
        "1e-9*((x-2)^2 + (y-2)^2)", ["x + y <= 2"], guess={"x": 0, "y": 0}, method=method
    )
    assert res.point == pytest.approx([1.0, 1.0], abs=1e-3)
    assert res.constraints[0].active


def test_constrained_small_magnitude_variable_and_bound() -> None:
    res = minimize_constrained("(x - 2e-9)^2", bounds={"x": (0.0, 1e-8)})
    assert res.point[0] == pytest.approx(2e-9, abs=1e-13)
    res = minimize_constrained("x", ["x >= 1e-9"], guess={"x": 1e-8})
    assert res.point[0] == pytest.approx(1e-9, abs=1e-13)


def test_a_small_magnitude_constraint_is_not_satisfied_by_ignoring_it() -> None:
    res = minimize_constrained("(x - 3)^2", ["x <= 1e-9"], guess={"x": 0})
    assert res.feasible
    assert res.point[0] == pytest.approx(1e-9, abs=1e-12)


def test_a_slack_constraint_is_not_active_because_another_unknown_is_large() -> None:
    # minimum at (1e6, 4): y <= 5 is one whole unit away from binding
    res = minimize_constrained("(x-1e6)^2 + (y-4)^2", ["y <= 5"], guess={"x": 0, "y": 0})
    assert res.constraints[0].slack == pytest.approx(1.0, abs=1e-3)
    assert not res.constraints[0].active


@pytest.mark.parametrize("method", ["hybr", "lm"])
def test_a_large_equation_does_not_excuse_an_unsolved_one(method: str) -> None:
    # y^2 + 1 = 0 has no real root, whatever the other equation's size
    res = solve_system(["1e12*(x-1) = 0", "y^2 + 1 = 0"], {"x": 5, "y": 1}, method=method)
    assert not res.converged


def test_a_small_residual_without_a_root_is_not_a_solution() -> None:
    assert not solve_system(["x^2 + 1e-10 = 0"], {"x": 1}, method="lm").converged
    assert not solve_system(["1e-10*(x^2 + 1) = 0"], {"x": 1}, method="lm").converged
    res = solve_system(["1e-19*(x - 3) = 0"], {"x": 0}, method="lm")
    assert res.converged and res.point[0] == pytest.approx(3.0)


def test_roots_are_told_from_poles_whatever_the_units() -> None:
    with pytest.raises(ValueError, match="pole"):
        solve_root("1e-30/(x - 0.3)", 0.0, 1.0)
    assert solve_root("1e-200*(x - 0.3)", 0.0, 1.0).roots == pytest.approx([0.3])
    res = solve_root("x - a", 0.0, 1e-18, {"a": 3e-19})
    assert res.roots == pytest.approx([3e-19], rel=1e-9, abs=0.0)


def test_a_cut_off_root_list_says_so() -> None:
    # sin(100x) has zeros at k*pi/100: 318 of them in [0.01, 10]
    res = solve_root("sin(100*x)", 0.01, 10.0)
    assert len(res.roots) == 50 and res.truncated
    assert not solve_root("sin(x)", 1.0, 4.0).truncated


@pytest.mark.parametrize(
    ("expr", "bounds", "at"),
    [
        ("x - log(x)", (1e-9, 1e6), 1.0),
        ("(log(x) - 1)^2", (1e-9, 1e6), math.e),
    ],
)
def test_box_minimum_is_found_in_a_very_wide_range(
    expr: str, bounds: tuple[float, float], at: float
) -> None:
    # d/dx vanishes at x = 1 and at x = e: a millionth of the range
    res = optimize_box(expr, {"x": bounds})
    assert res.point[0] == pytest.approx(at, abs=1e-4)
    assert res.converged


def test_a_steep_equation_beside_larger_ones_still_converges() -> None:
    # The solution is (416, -158, 49, 337); hybr stops 6e-8 of it away, which the third
    # equation (size 1.3e4, slope 7e2) sees as a residual above its own 1e-8.
    r = solve_system(
        [
            "0.39*x+0.93*a+0.66*b-0.83*c+0.1*x^3=7198897.53",
            "1.19*x+0.5*a-0.11*b-1.73*c+0.1*a^3=-394603.56",
            "2.68*x-2.67*a+1.73*b-0.82*c+0.1*b^3=13110.07",
            "0.75*x+0.77*a+0.33*b+2.69*c+0.1*c^3=3828388.34",
        ],
        {"x": 0.5, "a": 0.5, "b": 0.5, "c": 0.5},
    )
    want = {"x": 416.0, "a": -158.0, "b": 49.0, "c": 337.0}
    assert r.converged, r.message
    for name, value in zip(r.variables, r.point, strict=True):
        assert value == pytest.approx(want[name], rel=1e-10)
