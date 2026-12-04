"""A category X / Y of a picked or text column on export agrees with the screen.

``tests/fixtures/wire/cat_levels.json`` is written by the screen's vitest
(``frontend/src/lib/catLevels.test.ts``): the levels of each case and the position the canvas
gives each row. The export (``calc/axis_levels.py``) must give the same positions and label the
same levels. Synthetic data only.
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
from quantized.calc.axis_levels import apply_levels, map_levels

FIXTURE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "cat_levels.json").read_text("utf8")
)
client = TestClient(app)


@pytest.mark.parametrize("case", FIXTURE["cases"], ids=lambda c: c["name"][:40])
def test_positions_match_the_screen(case: dict[str, Any]) -> None:
    for row in case["rows"]:
        got = map_levels(
            row["values"] if None not in row["values"] else _nan(row["values"]), case["levels"]
        )
        want = np.array([np.nan if p is None else p for p in row["positions"]], dtype=float)
        np.testing.assert_array_equal(np.isnan(got), np.isnan(want))
        np.testing.assert_array_equal(got[~np.isnan(got)], want[~np.isnan(want)])


def _nan(values: list[Any]) -> list[float]:
    return [float("nan") if v is None else v for v in values]


def test_a_curve_on_y2_is_left_alone() -> None:
    x, series = apply_levels(
        [0, 1, 2],
        [("a", [5.0, 6.0, 7.0]), ("b", [5.0, 6.0, 7.0])],
        [False, True],
        None,
        {"values": [7.0, 5.0], "labels": ["seven", "five"]},
    )
    assert list(x) == [0, 1, 2]
    assert np.isnan(series[0][1][1]) and series[0][1][0] == 1.0 and series[0][1][2] == 0.0
    assert list(series[1][1]) == [5.0, 6.0, 7.0]


def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1].axes[0]


def _body(**extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [1.0, 2.0, 3.0, 4.0],
            "values": [[0.0, 10.0], [1.0, 30.0], [2.0, 20.0], [0.0, 30.0]],
            "labels": ["Word", "Num"],
            "units": ["", ""],
            "metadata": {},
            "cat_levels": {"0": ["b", "a", "10"]},
        },
        "fmt": "svg",
        **extra,
    }


def _labels(ax: Any, which: str) -> list[str]:
    ax.figure.canvas.draw()
    ticks = ax.get_xticklabels() if which == "x" else ax.get_yticklabels()
    return [t.get_text() for t in ticks if t.get_text()]


def test_a_text_x_column_draws_its_levels_not_its_codes(monkeypatch: pytest.MonkeyPatch) -> None:
    cat = {"values": [1.0, 0.0, 2.0], "labels": ["a", "b", "10"]}
    ax = _axes(monkeypatch, _body(x_key=0, y_keys=[1], x_cat=cat))
    assert _labels(ax, "x") == ["a", "b", "10"]
    assert list(ax.lines[0].get_xdata()) == [
        1.0,
        0.0,
        2.0,
        1.0,
    ]  # the codes 0, 1, 2, 0 at their levels


def test_a_text_y_column_draws_a_category_y_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    cat = {"values": [1.0, 0.0, 2.0], "labels": ["a", "b", "10"]}
    ax = _axes(monkeypatch, _body(x_key=1, y_keys=[0], y_cat=cat))
    assert _labels(ax, "y") == ["a", "b", "10"]
    assert list(ax.lines[0].get_ydata()) == [1.0, 0.0, 2.0, 1.0]


def test_a_bad_request_is_refused() -> None:
    r = client.post(
        "/api/export/figure", json=_body(x_key=0, y_keys=[1], x_cat={"values": [1.0], "labels": []})
    )
    assert r.status_code == 422
