"""The rules ``qz run`` keeps beside the app's own are the same rules: the width
of a recipe's input and the steps that depend on X's unit over one shared table
(``frontend/src/lib/recipeRules.test.ts`` reads it too), the rest read out of
the TypeScript sources."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from quantized import recipe_layout, recipe_params, recipe_range
from quantized.datastruct import DataStruct
from quantized.recipe_run import STEP_KINDS

LIB = Path(__file__).resolve().parents[1] / "frontend/src/lib"
RULES = json.loads((LIB / "__fixtures__/recipeRules.json").read_text(encoding="utf-8"))


def _source(name: str) -> str:
    text = (LIB / name).read_text(encoding="utf-8")
    return re.sub(r"/\*.*?\*/|//[^\n]*", "", text, flags=re.DOTALL)


def _names(name: str, pattern: str) -> set[str]:
    found = re.search(pattern, _source(name), re.DOTALL)
    assert found, f"{name} changed shape: update this reader"
    return set(re.findall(r'"([\w-]+)"', found.group(1)))


@pytest.mark.parametrize("case", RULES["width"], ids=lambda c: c["name"])
def test_the_width_bounds_are_the_apps(case: dict[str, Any]) -> None:
    expects = {"columns": [{}] * case["columns"]}
    got = recipe_layout.width_bounds(case["steps"], expects)
    assert (None if got is None else list(got)) == case["bounds"]
    assert recipe_layout.width_bounds(case["steps"], {**expects, "fullWidth": True}) is None


@pytest.mark.parametrize("case", RULES["xUnit"], ids=lambda c: json.dumps(c["params"]))
def test_the_same_steps_depend_on_the_x_unit(case: dict[str, Any]) -> None:
    data = DataStruct.create(
        np.arange(3.0), np.ones((3, 1)), labels=["a"], units=[""], metadata={"x_column_unit": "s"}
    )
    recipe_range.check_x_unit({**case["params"], "xUnit": "s"}, data)
    if case["needs"]:
        with pytest.raises(ValueError, match="recorded for X in Oe"):
            recipe_range.check_x_unit({**case["params"], "xUnit": "Oe"}, data)
    else:
        recipe_range.check_x_unit({**case["params"], "xUnit": "Oe"}, data)


def test_the_lists_are_the_apps() -> None:
    keeping = _names("signalRange.ts", r"ROW_KEEPING_SIGOP[^=]*= new Set\(\[(.*?)\]\)")
    assert keeping == set(recipe_range._ROW_KEEPING)
    need = re.search(r"SPECTRAL_NEED = (\d+)", _source("signalRange.ts"))
    assert need and int(need.group(1)) == recipe_range._SIGOP_NEED
    methods = _names("transformSigop.ts", r"SIGOP_METHODS[^=]*= \[(.*?)\]")
    assert methods == set(recipe_params._SIGOP_METHODS)
    kinds = _names("pipeline.ts", r"STEP_KINDS[^=]*= \[(.*?)\]")
    assert kinds == set(STEP_KINDS)
    assert _names("recipeExpect.ts", r"KEEPS_COLUMNS = new Set\(\[(.*?)\]\)") == set(
        recipe_layout._KEEPS_COLUMNS
    )
    assert _names("recipeWidth.ts", r"UNLISTED = new Set\(\[(.*?)\]\)") == set(
        recipe_layout._UNLISTED
    )


@pytest.mark.parametrize(
    ("op", "source"), [("resample", "transformResample.ts"), ("sigop", "transformSigop.ts")]
)
def test_every_parameter_of_these_steps_is_accepted(op: str, source: str) -> None:
    body = re.search(rf"interface {op.capitalize()}Params \{{(.*?)\n\}}", _source(source), re.S)
    assert body, f"{source} changed shape: update this reader"
    written = set(re.findall(r"^\s*(\w+)\??:", body.group(1), re.M))
    provenance = re.search(r"return \{ (input: .*?) \};", _source("transformRun.ts"))
    assert provenance and "outputs:" in provenance.group(1), "recordedProvenance changed shape"
    written |= {"input", "inputIsTarget", "outputs"}
    assert {"op", "fitRange"} <= written
    assert written - recipe_params._STEP_KEYS[op] == set()
