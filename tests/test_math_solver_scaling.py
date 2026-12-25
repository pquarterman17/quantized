"""The solver extras give the same answer whatever the size of the numbers.

References are the analytic minima and roots of the expressions themselves.
"""

from __future__ import annotations

import pytest

from quantized.calc.math_solve import optimize_box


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
