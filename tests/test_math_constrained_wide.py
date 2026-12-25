"""Wide bounds must not decide where the constrained optimiser stops.

References are the analytic optima. A bound that is far from the answer changes
nothing about the problem, so the answer must not depend on it.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pytest

from quantized.calc import math_constrained
from quantized.calc.math_constrained import minimize_constrained

METHODS = ["SLSQP", "trust-constr"]


def _box(w: float, *names: str) -> dict[str, tuple[float, float]]:
    return {n: (-w, w) for n in names}


@pytest.mark.parametrize("method", METHODS)
@pytest.mark.parametrize("width", [1e3, 1e4, 1e6, 1e9])
def test_wide_bounds_do_not_move_a_constrained_minimum(method: str, width: float) -> None:
    # the projection of (3, 2) onto x + y <= 4 is (2.5, 1.5)
    res = minimize_constrained(
        "(x-3)^2+(y-2)^2", ["x+y<=4"], bounds=_box(width, "x", "y"), method=method
    )
    assert res.converged
    assert res.point == pytest.approx([2.5, 1.5], abs=1e-3)


@pytest.mark.parametrize(
    ("expr", "bounds", "start", "at"),
    [
        ("(1-x)^2+100*(y-x^2)^2", _box(1000, "x", "y"), {"x": -1.2, "y": 1}, [1.0, 1.0]),
        ("(sqrt(x)-2)^2", {"x": (0.0, 1e8)}, {"x": 1}, [4.0]),
    ],
)
def test_wide_bounds_do_not_stop_a_free_minimum_short(
    expr: str, bounds: dict[str, tuple[float, float]], start: dict[str, float], at: list[float]
) -> None:
    res = minimize_constrained(expr, bounds=bounds, guess=start)
    assert res.point == pytest.approx(at, abs=1e-4)


@pytest.mark.parametrize("method", METHODS)
def test_a_wide_positive_range_reaches_the_minimum_of_x_minus_log_x(method: str) -> None:
    res = minimize_constrained("x-log(x)", bounds={"x": (1e-9, 1e4)}, method=method)
    assert res.point[0] == pytest.approx(1.0, abs=1e-3)


def test_a_steep_constraint_inside_a_box_stays_feasible() -> None:
    # by symmetry the stationary point of x + y on exp(x) + exp(y) = 4 is x = y = ln 2
    res = minimize_constrained(
        "x+y",
        ["exp(x)+exp(y)>=4"],
        bounds=_box(30, "x", "y"),
        guess={"x": 1, "y": 1},
        method="trust-constr",
    )
    assert res.feasible
    assert res.point == pytest.approx([math.log(2)] * 2, abs=1e-3)


@pytest.mark.parametrize("method", METHODS)
def test_a_distant_start_reaches_the_constrained_minimum(method: str) -> None:
    res = minimize_constrained(
        "x+y", ["x^2+y^2<=2"], guess={"x": 5000, "y": 5000}, method=method
    )
    assert res.converged
    assert res.point == pytest.approx([-1.0, -1.0], abs=1e-4)


@pytest.mark.parametrize(
    ("expr", "constraint", "start", "best"),
    [
        # the least value of x + 2y on xy = 1 is 2 sqrt(2)
        ("x+2*y", "x*y>=1", (5671, 4000), 2 * math.sqrt(2)),
        ("x+2*y", "x*y>=1", (2264, 1500), 2 * math.sqrt(2)),
        ("(x-1)^2+100*(y-x^2)^2", "x+y<=3", (113, 60), 0.0),
        ("(x-1)^2+100*(y-x^2)^2", "x+y<=3", (249, 200), 0.0),
    ],
)
def test_a_reported_success_is_the_minimum(
    expr: str, constraint: str, start: tuple[float, float], best: float
) -> None:
    guess = {"x": start[0], "y": start[1]}
    res = minimize_constrained(expr, [constraint, "x>=0.1"], guess=guess, method="trust-constr")
    assert res.converged
    assert res.value == pytest.approx(best, abs=1e-4)


def test_a_success_reported_short_of_the_minimum_is_carried_on(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # Where a solver stops depends on rounding, so the short stop is forced here:
    # trust-constr hands back a point on the circle, 14 degrees from the minimum.
    real = math_constrained.minimize

    def short(fun: Any, x0: Any, *args: Any, **kwargs: Any) -> Any:
        res = real(fun, x0, *args, **kwargs)
        if kwargs.get("method") == "trust-constr":
            res.x = np.array([-1.2, -math.sqrt(2 - 1.44)])
            res.success = True
        return res

    monkeypatch.setattr(math_constrained, "minimize", short)
    res = minimize_constrained(
        "x+y", ["x^2+y^2<=2"], guess={"x": 1, "y": 0.5}, method="trust-constr"
    )
    assert res.converged
    assert res.point == pytest.approx([-1.0, -1.0], abs=1e-4)


def test_a_linear_programme_in_a_wide_box_reaches_its_vertex() -> None:
    # vertices of x <= 4, 2y <= 12, 3x + 2y <= 18: the maximum of 3x + 5y is 36 at (2, 6)
    res = minimize_constrained(
        "3*x+5*y",
        ["x<=4", "2*y<=12", "3*x+2*y<=18"],
        bounds={"x": (0.0, 1e4), "y": (0.0, 1e4)},
        sense="max",
        method="trust-constr",
    )
    assert res.value == pytest.approx(36.0, abs=1e-3)


def test_a_problem_without_a_minimum_gives_up_at_scipys_usual_iteration_count(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runs = []
    real = math_constrained.minimize

    def spy(*args, **kwargs):
        runs.append(real(*args, **kwargs))
        return runs[-1]

    monkeypatch.setattr(math_constrained, "minimize", spy)
    r = math_constrained.minimize_constrained(
        "x", ["x<=1"], guess={"x": 0.0}, method="trust-constr"
    )
    assert not r.converged
    assert len(runs) == 2 and max(run.nit for run in runs) <= 1000
