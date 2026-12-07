"""A category Y2 of a picked or text column on export agrees with the screen (item 54, P6).

``tests/fixtures/wire/cat_y2.json`` is written by the screen's vitest
(``frontend/src/lib/catY2.test.ts``): the ordinal position the canvas gives each Y2 row. The export
(``calc/axis_levels.py``, the request's ``y2_cat``) must give the same positions, leave the left
curve alone and name the levels on the right axis. Synthetic data only.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.axis_levels import apply_levels

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "cat_y2.json").read_text("utf8")
)
client = TestClient(app)


def _nan(values: list[Any]) -> list[float]:
    return [float("nan") if v is None else float(v) for v in values]


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"][:40])
def test_y2_positions_match_the_screen(case: dict[str, Any]) -> None:
    x = list(range(len(case["y"])))
    _, series = apply_levels(
        x,
        [("y", _nan(case["y"])), ("y2", _nan(case["y2_values"]))],
        [False, True],
        None,
        None,
        {"values": case["levels"], "labels": case["labels"]},
    )
    want = np.array(_nan(case["y2_positions"]))
    got = np.asarray(series[1][1], dtype=float)
    np.testing.assert_array_equal(np.isnan(got), np.isnan(want))
    np.testing.assert_array_equal(got[~np.isnan(got)], want[~np.isnan(want)])
    assert list(series[0][1]) == _nan(case["y"])  # the left curve is not a category


def _twin(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[Any]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return list(kept[-1].axes)


def test_the_export_labels_the_right_axis_with_its_levels(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        "dataset": {
            "time": [1.0, 2.0, 3.0, 4.0],
            "values": [[10.0, 0.0], [20.0, 1.0], [30.0, 2.0], [40.0, 0.0]],
            "labels": ["Num", "Word"],
            "units": ["", ""],
            "metadata": {},
            "cat_levels": {"1": ["b", "a", "10"]},
        },
        "fmt": "svg",
        "y_keys": [0, 1],
        "y2_keys": [1],
        "y2_cat": {"values": [1.0, 0.0, 2.0], "labels": ["a", "b", "10"]},
    }
    axes = _twin(monkeypatch, body)
    right = axes[1]  # the twin
    right.figure.canvas.draw()
    names = [t.get_text() for t in right.get_yticklabels() if t.get_text()]
    assert names == ["a", "b", "10"]
    assert list(right.lines[0].get_ydata()) == [1.0, 0.0, 2.0, 1.0]  # the codes at their levels
    left = axes[0]
    assert list(left.lines[0].get_ydata()) == [10.0, 20.0, 30.0, 40.0]


def test_a_bad_y2_levels_request_is_refused() -> None:
    r = client.post(
        "/api/export/figure",
        json={
            "dataset": {
                "time": [1.0],
                "values": [[1.0]],
                "labels": ["a"],
                "units": [""],
                "metadata": {},
            },
            "fmt": "svg",
            "y2_keys": [0],
            "y2_cat": {"values": [1.0], "labels": []},
        },
    )
    assert r.status_code == 422
