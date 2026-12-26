"""The "dependent equations" warning of the system solver does not depend on units.

Each system is written down with its analytic answer; only the sizes of the
equations and of the unknowns differ between the cases.
"""

from __future__ import annotations

import pytest

from quantized.calc.math_system import solve_system

SIZES = [1e-12, 1e-9, 1.0, 1e6, 1e12]


def _dependent(warnings: list[str]) -> bool:
    return any("dependent" in w or "singular" in w for w in warnings)


@pytest.mark.parametrize("guess", [0.0, 1.0, 10.0])
def test_equations_of_very_different_size_with_one_solution(guess: float) -> None:
    r = solve_system(["1e-9*(a+b) = 3e-9", "1e6*(a-b) = 1e6"], {"a": guess, "b": guess})
    assert r.point == pytest.approx([2.0, 1.0], abs=1e-6)
    assert r.warnings == []


@pytest.mark.parametrize("size", SIZES)
def test_unknowns_of_very_different_size_with_one_solution(size: float) -> None:
    # u = a/size: u + b = 3, u - b = 1
    r = solve_system([f"{1 / size!r}*a + b = 3", f"{1 / size!r}*a - b = 1"], {"a": size, "b": 0.0})
    assert r.point == pytest.approx([2 * size, 1.0], rel=1e-6, abs=0.0)
    assert r.warnings == []


def test_nonlinear_equations_in_a_tiny_unknown() -> None:
    r = solve_system(["(1e12*a)^3 + b = 9", "(1e12*a)^3 - b = 7"], {"a": 1.5e-12, "b": 0.5})
    assert r.point == pytest.approx([2e-12, 1.0], rel=1e-6, abs=0.0)
    assert r.warnings == []


@pytest.mark.parametrize("size", SIZES)
def test_a_dependent_system_warns_at_every_size(size: float) -> None:
    eqs = [f"{size!r}*(x + y) = {3 * size!r}", f"{2 * size!r}*x + {2 * size!r}*y = {6 * size!r}"]
    r = solve_system(eqs, {"x": 1.0, "y": 1.0})
    assert "rank 1 of 2" in r.warnings[0]


@pytest.mark.parametrize("size", SIZES)
def test_dependent_equations_of_different_size_and_unknown_warn(size: float) -> None:
    u = f"{1 / size!r}*a"
    r = solve_system([f"1e-9*({u} + b) = 3e-9", f"1e6*({u} + b) = 3e6"], {"a": size, "b": 1.0})
    assert "rank 1 of 2" in r.warnings[0]


@pytest.mark.parametrize("start", [0.0, 0.7, 1234.567])
def test_an_unknown_that_cancels_out_is_dependent_not_rounding(start: float) -> None:
    # y is in no equation once x + y - y is worked out; differencing leaves only rounding
    r = solve_system(["x + y - y = 1", "2*x = 2"], {"x": 0.0, "y": start})
    assert "rank 1 of 2" in r.warnings[0]


@pytest.mark.parametrize("size", [1e-9, 1.0, 1e9])
def test_an_inconsistent_system_is_not_solved_and_says_dependent(size: float) -> None:
    r = solve_system([f"{size!r}*(x + y) = {size!r}", "x + y = 2"], {"x": 0.0, "y": 0.0})
    assert not r.converged
    assert "rank 1 of 2" in r.warnings[0]


@pytest.mark.parametrize("size", [1e-9, 1.0, 1e9])
def test_where_a_near_dependent_system_is_called_dependent(size: float) -> None:
    # [[1, 1], [1, 1+d]] has smallest/largest singular value d/4: the line is 1e-7
    def warnings(d: float) -> list[str]:
        second = f"{size!r}*(x + {1 + d!r}*y) = {size * (2 + d)!r}"
        return solve_system(["x + y = 2", second], {"x": 0.0, "y": 0.0}).warnings

    assert _dependent(warnings(1e-8))
    assert not _dependent(warnings(1e-5))


@pytest.mark.parametrize(
    "equations",
    [["x^2 + y^2 = 4", "x = 2"], ["(x - y)^2 = 0", "x + y = 2"], ["x*y = 0", "x = y"]],
)
def test_a_root_where_the_derivatives_vanish_still_warns(equations: list[str]) -> None:
    assert _dependent(solve_system(equations, {"x": 1.0, "y": 1.0}).warnings)


def test_one_equation_with_a_double_root_has_no_warning() -> None:
    assert solve_system(["(x - 1)^2 = 0"], {"x": 3.0}).warnings == []


@pytest.mark.parametrize(
    ("equations", "guess"),
    [
        (["d^2 = 1e-13", "t = 2*d"], {"d": 1.0, "t": 1.0}),
        (["x^2 = 1e-12", "y = 1"], {"x": 1.0, "y": 1.0}),
        (["x^2 = 1e-12", "y = 1"], {"x": 1000.0, "y": 1.0}),
        (["x^2 = 1e-6", "x + y = 1"], {"x": 1000.0, "y": 0.0}),
        (["x^2 = 1", "x + y = 3"], {"x": 1e6, "y": 0.0}),
        (["x^3 = 8", "x + y = 3"], {"x": 1e6, "y": 0.0}),
        (["x*y = 1e-6", "x = y"], {"x": 1000.0, "y": 1000.0}),
        (["x^2 + y^2 = 1e-12", "x = y"], {"x": 1.0, "y": 1.0}),
    ],
)
def test_a_simple_root_reached_from_a_far_start_has_no_warning(
    equations: list[str], guess: dict[str, float]
) -> None:
    r = solve_system(equations, guess)
    assert r.converged
    assert r.warnings == []


@pytest.mark.parametrize("start", [1.0, 1e3])
@pytest.mark.parametrize(
    "equations",
    [
        ["x^2 + y^2 = 4", "x = 2"],
        ["(x - y)^2 = 0", "x + y = 2"],
        ["x*y = 0", "x = y"],
        ["x^2 = 0", "y = 1"],
        ["(x - 1)^2 = 0", "x + y = 3"],
    ],
)
def test_a_tangent_or_double_root_warns_from_near_and_far(
    equations: list[str], start: float
) -> None:
    assert _dependent(solve_system(equations, {"x": start, "y": start}).warnings)


@pytest.mark.parametrize(
    ("total", "guess"),
    [
        (2.625514894948464, {"x": 3.670658449496376, "y": 4996.090511731164}),
        (1.474600733340861, {"x": 19.57596925469499, "y": 0.06434008280207114}),
    ],
)
def test_a_double_root_at_a_small_value_warns_from_a_far_start(
    total: float, guess: dict[str, float]
) -> None:
    # the solver is left a few 1e-9 from 0.001: not small beside 1e-4 of the value
    r = solve_system(["(x - 0.001)^2 = 0", f"x + y = {total!r}"], guess)
    assert r.converged
    assert _dependent(r.warnings)


@pytest.mark.parametrize(
    ("equations", "guess"),
    [
        (["sin(1e5*x) = y", "y = 0"], {"x": 1e-6, "y": 0.1}),
        (["y = (x/1e-6)^3 + x/1e-6", "y = 0"], {"x": 1e-6, "y": 1.0}),
        *[
            ([f"{k!r}*a + ({k!r}*a)^3 = 0", "a + b = 1"], {"a": 1 / k, "b": 0.0})
            for k in (1e5, 1e6, 1e7, 1e8)
        ],
    ],
)
def test_a_simple_root_at_zero_of_a_small_unknown_has_no_warning(
    equations: list[str], guess: dict[str, float]
) -> None:
    r = solve_system(equations, guess)
    assert r.converged
    assert r.warnings == []


def test_a_product_root_of_a_rescaled_system_warns() -> None:
    """Both unknowns are 0 at this root and the product's derivatives vanish there."""
    x, y = "(5.4742229964015104e-08*x)", "(2.3509023893032885e-10*y)"
    r = solve_system(
        [
            f"8.323775811743761e-07*{x}*{y} = 0",
            f"0.031114651867109457*{x} = (-0.06839714012145796)*{y}",
        ],
        {"x": 1396957.5385734611, "y": 40947611.125953354},
    )
    assert _dependent(r.warnings)


def test_known_limit_a_tangent_root_of_a_badly_scaled_system() -> None:
    """Known limit: the line touches the circle at (1, 1), but the solver stops
    short of it (6e-5 to 2e-3, by platform; it may say that it did not converge),
    where the Jacobian is not yet singular, so there is no warning."""
    r = solve_system(
        ["1e-09*x^2 + 1e-09*y^2 = 2e-09", "1e6*x + 1e6*y = 2e6"], {"x": 1.05, "y": 0.95}
    )
    assert r.point == pytest.approx([1.0, 1.0], abs=5e-3)
    assert not _dependent(r.warnings)
