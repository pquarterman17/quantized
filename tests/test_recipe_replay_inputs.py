"""``qz run`` on a file unlike the recording one: recorded positions and ranges
must mean what they meant, or the file fails with a reason."""

from __future__ import annotations

import json
from typing import Any

import numpy as np
import pytest

from quantized.cli_run import run_command
from quantized.datastruct import DataStruct
from quantized.recipe_run import RecipeRun, parse_recipe, run_recipe

X = np.arange(10.0)


def _data(*cols: np.ndarray, labels: str, **meta: Any) -> DataStruct:
    return DataStruct.create(
        X, np.column_stack(cols), labels=labels.split(), units=[""] * len(cols), metadata=meta
    )


def _run(steps: list[tuple[str, dict[str, Any]]], data: DataStruct, **extra: Any) -> RecipeRun:
    doc = {
        "version": 1,
        "name": "t",
        "steps": [{"label": k, "code": "", "kind": k, "params": p} for k, p in steps],
        **extra,
    }
    return run_recipe(parse_recipe(json.dumps(doc)), data)


def _expects(*names: str, full: bool) -> dict[str, Any]:
    cols = [{"name": n, "unit": "", "required": True} for n in names]
    return {"columns": cols, "metadata": [], **({"fullWidth": True} if full else {})}


TWO_FORMULAS = [
    ("expression", {"name": "s", "expr": "A+B"}),
    ("expression", {"name": "q", "expr": "C*2"}),
]


def test_an_extra_column_does_not_become_the_added_column() -> None:
    wide = _data(X**2, X + 100, X * 0 + 7, labels="a b junk")
    run = _run(TWO_FORMULAS, wide, expects=_expects("a", "b", full=True))
    assert run.data.labels == ("a", "b", "s", "q")
    np.testing.assert_array_equal(run.data.values[:, 3], 2 * (X**2 + X + 100))
    assert any("left out" in w for w in run.warnings)


def test_a_missing_unread_column_stays_blank_in_its_place() -> None:
    expects = _expects("a", "b", full=True)
    expects["columns"].append({"name": "c", "unit": "", "required": False})
    run = _run(
        [("expression", {"name": "s", "expr": "A+B"}), ("expression", {"name": "q", "expr": "D"})],
        _data(X, X, labels="a b"),
        expects=expects,
    )
    assert run.data.labels == ("a", "b", "c", "s", "q")
    np.testing.assert_array_equal(run.data.values[:, 4], 2 * X)


def test_an_older_recipe_refuses_a_file_where_the_position_is_taken() -> None:
    wide = _data(X**2, X + 100, X * 0 + 7, labels="a b junk")
    with pytest.raises(ValueError, match="column the recipe adds"):
        _run(TWO_FORMULAS, wide, expects=_expects("a", "b", full=False))
    # the recording layout still runs as it always did
    run = _run(TWO_FORMULAS, _data(X**2, X, labels="a b"), expects=_expects("a", "b", full=False))
    np.testing.assert_array_equal(run.data.values[:, 3], 2 * (X**2 + X))


def test_a_null_correction_setting_is_not_set_as_in_the_app() -> None:
    run = _run([("correction", {"params": {"yOff": 1, "xTrimMin": None}})], _data(X, labels="a"))
    np.testing.assert_array_equal(run.data.values[:, 0], X - 1)


def test_an_unknown_correction_refuses_the_recipe() -> None:
    with pytest.raises(ValueError, match="unsupported correction"):
        _run([("correction", {"params": {"yOff": 1, "newThing": 3}})], _data(X, labels="a"))


def test_every_correction_the_app_can_send_is_known_headless() -> None:
    from quantized.recipe_params import _CORRECTION_KEYS
    from quantized.routes.corrections import CorrectionParams

    wire = {f.alias for f in CorrectionParams.model_fields.values()}
    assert wire <= _CORRECTION_KEYS


def test_a_fit_on_another_number_of_points_than_recorded_says_so() -> None:
    step = {"model": "Linear", "yKey": 0, "p0": None, "nPoints": 7, "statsVersion": 2}
    run = _run([("fit", step)], _data(X, labels="a"))
    assert any("fit 10 points; the app fit 7" in w for w in run.warnings)


def test_points_outside_the_first_files_extent_are_said() -> None:
    step = {"model": "Linear", "yKey": 0, "p0": None, "range": [0, 6], "statsVersion": 2}
    run = _run([("fit", step)], _data(X, labels="a"))
    assert any("3 points outside the recorded fit window" in w for w in run.warnings)
    chosen = _run([("fit", {**step, "fitRange": {"x": [0, 6]}})], _data(X, labels="a"))
    assert not any("window" in w for w in chosen.warnings)


def test_qz_run_fails_an_input_that_is_its_own_background(tmp_path: Any) -> None:
    step = {"label": "c", "code": "", "kind": "correction", "params": {"params": {}, "bg": {}}}
    recipe = tmp_path / "r.json"
    recipe.write_text(json.dumps({"version": 1, "name": "r", "steps": [step]}))
    data = tmp_path / "d.csv"
    data.write_text("x,a\n0,1\n1,2\n")
    args = [str(recipe), str(data), "--background", str(data), "--out", str(tmp_path / "out")]
    assert run_command(args) == 1
    assert "own --background" in (tmp_path / "out" / "run-report.json").read_text()
