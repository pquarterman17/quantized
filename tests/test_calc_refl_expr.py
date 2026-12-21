"""calc.refl_expr against the grammar fixture shared with the TypeScript evaluator."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from quantized.calc.refl_expr import ExprError, evaluate, evaluate_system, topological_order

_FIX = json.loads((Path(__file__).parent / "fixtures" / "refl_expr_cases.json").read_text())


@pytest.mark.parametrize("case", _FIX["cases"], ids=lambda c: repr(c["expr"]))
def test_case(case: dict) -> None:
    if "error" in case:
        with pytest.raises(ExprError) as exc:
            evaluate(case["expr"], case["vars"])
        assert exc.value.kind == case["error"]
    else:
        assert math.isclose(evaluate(case["expr"], case["vars"]), case["value"], rel_tol=1e-12)


@pytest.mark.parametrize("sysc", _FIX["systems"], ids=lambda c: c["name"])
def test_system(sysc: dict) -> None:
    if "error" in sysc:
        with pytest.raises(ExprError) as exc:
            evaluate_system(sysc["system"], sysc["vars"])
        assert exc.value.kind == sysc["error"]
        return
    got = evaluate_system(sysc["system"], sysc["vars"])
    assert set(got) == set(sysc["values"])
    for k, v in sysc["values"].items():
        assert math.isclose(got[k], v, rel_tol=1e-12)


def test_deep_nesting_is_a_syntax_error_not_a_crash() -> None:
    with pytest.raises(ExprError) as exc:
        evaluate("(" * 150 + "1" + ")" * 150)
    assert exc.value.kind == "syntax"
    with pytest.raises(ExprError):
        evaluate("-" * 500 + "1")


def test_no_python_is_executed() -> None:
    for bad in ("__import__('os')", "a.__class__", "1 if 1 else 2", "[1]", "lambda: 1"):
        with pytest.raises(ExprError):
            evaluate(bad, {"a": 1})


def test_topological_order_is_dependency_first() -> None:
    assert topological_order({"a": ["b"], "b": ["c"], "c": []}) == ["c", "b", "a"]


def test_a_number_too_large_to_hold_is_refused() -> None:
    # 1e999 overflows to inf as a float: a literal must be finite, like every result.
    with pytest.raises(ExprError):
        evaluate("1e999")
