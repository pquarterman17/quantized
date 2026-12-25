"""Function names typed in another case are accepted headless too."""

from __future__ import annotations

import numpy as np

from quantized.calc.column_formula import evaluate_formula
from quantized.calc.map_formula import map_formula
from quantized.calc.map_ops import MapGrid
from quantized.datastruct import DataStruct


def test_function_names_ignore_case_but_columns_do_not() -> None:
    data = DataStruct.create([0.0, 1.0], np.array([[4.0], [9.0]]), labels=["m"], units=[""])
    assert evaluate_formula(data, "SQRT(A) + Max(A, 0)").tolist() == [6.0, 12.0]
    x, y, z = np.array([0.0, 1.0]), np.array([0.0]), np.array([[4.0, 9.0]])
    grid = MapGrid(x, y, z, "x", "", "y", "", "", {})
    out, info = map_formula(grid, "Sqrt(z)")
    assert out.z.tolist() == [[2.0, 3.0]]
    assert info["expr"] == "sqrt(z)"
