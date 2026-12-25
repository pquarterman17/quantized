"""Function names typed in another case are accepted headless too."""

from __future__ import annotations

import numpy as np
import pytest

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


def test_a_name_excel_reads_otherwise_is_refused_not_respelled() -> None:
    data = DataStruct.create([0.0], np.array([[100.0]]), labels=["m"], units=[""])
    with pytest.raises(ValueError, match="base 10 in Excel"):
        evaluate_formula(data, "LOG(A)")
    assert evaluate_formula(data, "log(A)")[0] == pytest.approx(np.log(100.0))
    z = np.array([[100.0]])
    grid = MapGrid(np.array([0.0]), np.array([0.0]), z, "x", "", "y", "", "", {})
    cases = (("LOG(z)", "base 10"), ("ATAN2(z, 1)", "x first"), ("log(z, 10)", "at most 1"))
    for typed, line in cases:
        with pytest.raises(ValueError, match=line):
            map_formula(grid, typed)
