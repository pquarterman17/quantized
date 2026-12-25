"""A replayed √Y error column uses the counting time of the file it runs on."""

from __future__ import annotations

import json

import numpy as np
import pytest

import quantized.api as qz
from quantized.datastruct import DataStruct
from quantized.recipe_run import parse_recipe, run_recipe

# Recorded on a scan that counted 24 s per point.
_STEP = {
    "id": "1", "kind": "expression", "label": "Add error", "code": "qz.addColumn()",
    "enabled": True,
    "params": {"name": "err", "expr": "sqrt(max(A * 24, 1)) / 24", "errorOf": "A",
               "errorSource": "sqrt"},
}
_RECIPE = parse_recipe(json.dumps({"version": 1, "name": "r", "steps": [_STEP]}))
_Y = np.array([0.0, 0.5, 10.0, 400.0])


def _scan(unit: str, **metadata: object) -> DataStruct:
    return DataStruct(time=np.arange(4.0), values=_Y[:, None].copy(), labels=("I",),
                      units=(unit,), metadata=dict(metadata))


@pytest.mark.parametrize(("key", "t"), [("counting_time", 2.0), ("time_per_step", 0.1)])
def test_each_file_gets_its_own_counting_time(key: str, t: float) -> None:
    out = run_recipe(_RECIPE, _scan("cps", **{key: t})).data
    np.testing.assert_allclose(out.column(1), np.sqrt(np.maximum(_Y * t, 1)) / t)


@pytest.mark.parametrize("unit", ["cps", "counts", "V"])
def test_unknown_or_raw_counts_give_plain_sqrt(unit: str) -> None:
    # counts that are not whole numbers, a rate with no time, a non-count unit
    out = run_recipe(_RECIPE, _scan(unit)).data
    np.testing.assert_allclose(out.column(1), np.sqrt(np.maximum(_Y, 1)))


def test_the_exported_scripts_helper() -> None:
    assert qz.sqrt_error_formula(_scan("cps", counting_time=3), "A") == (
        "sqrt(max(A * 3.0, 1)) / 3.0"
    )
    assert qz.sqrt_error_formula(_scan("cps"), "B") is None
