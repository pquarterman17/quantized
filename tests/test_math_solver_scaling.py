"""The solver extras give the same answer whatever the size of the numbers.

References are the analytic minima and roots of the expressions themselves.
"""

from __future__ import annotations

import pytest

from quantized.calc.math_constrained import minimize_constrained
from quantized.calc.math_solve import optimize_box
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
