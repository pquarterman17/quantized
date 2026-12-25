"""Function names typed in another case are accepted headless too."""

from __future__ import annotations

import re
from pathlib import Path

import numpy as np
import pytest

from quantized.calc.column_formula import evaluate_formula
from quantized.calc.column_formula_names import (
    _EXCEL_DIFFERS,
    _MAX_ARGS,
    called_names,
    extra_arguments,
)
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


@pytest.mark.parametrize("typed", ["TRUNC(z, 1)", "trunc(z, 1)", "GCD(z, 12, 18)", "MOD(z, 5, 2)"])
def test_a_map_formula_refuses_arguments_it_would_ignore(typed: str) -> None:
    grid = MapGrid(np.array([0.0]), np.array([0.0]), np.array([[12.0]]), "x", "", "y", "", "", {})
    with pytest.raises(ValueError, match="takes at most"):
        map_formula(grid, typed)
    assert map_formula(grid, "Gcd(z, 18)")[0].z.tolist() == [[6.0]]


def test_a_comma_in_quotes_is_no_argument() -> None:
    assert extra_arguments("abs(col('a, b'))") is None
    assert extra_arguments("abs(col('a, b'), 2)") is not None


def test_calls_are_read_in_one_pass() -> None:
    typed = "sin (x) + LOG10(z, abs(2)) * (y) + 'a(b' + 3(4)"
    assert called_names(typed) == ["sin", "LOG10", "abs"]
    for many in ("A" * 200_000, "A " * 100_000, "a(" * 50_000):  # no backtracking
        assert extra_arguments(many) is None


def test_the_tables_are_the_pages_own() -> None:
    source = Path(__file__).parents[1] / "frontend" / "src" / "lib" / "formulaExcel.ts"
    text = source.read_text(encoding="utf-8")
    limits = {
        name: int(most)
        for most, names in re.findall(r"\.\.\.upTo\((\d+), \"([^\"]+)\"\)", text)
        for name in names.split()
    }
    assert len(limits) > 90
    assert limits == _MAX_ARGS
    lines = dict(re.findall(r"^  (\w+): \"([^\"]+)\",$", text, re.M))
    assert {name: lines[name] for name in _EXCEL_DIFFERS} == _EXCEL_DIFFERS
