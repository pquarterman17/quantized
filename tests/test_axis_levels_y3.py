"""A category Y3 axis on export (item 54, P6): the Y3+ twin of ``test_axis_levels_y2.py``.

``y_axes[].cat`` (``calc/axis_levels.py``) maps that axis' curves to level positions, labels the
outer right axis with the level texts, and leaves the left axis and Y2 alone. Synthetic data only.
"""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.axis_levels import apply_levels

client = TestClient(app)

BODY: dict[str, Any] = {
    "dataset": {
        "time": [1.0, 2.0, 3.0, 4.0],
        "values": [[10.0, 0.0, 5.0], [20.0, 1.0, 7.0], [30.0, 2.0, 5.0], [40.0, 0.0, 9.0]],
        "labels": ["Num", "Word", "Third"],
        "units": ["", "", ""],
        "metadata": {},
        "cat_levels": {"1": ["b", "a", "10"]},
    },
    "fmt": "svg",
    "y_keys": [0, 1, 2],
    "y2_keys": [2],
    "y_axes": [{"keys": [1], "cat": {"values": [1.0, 0.0, 2.0], "labels": ["a", "b", "10"]}}],
}


def _ticks(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[tuple[Any, list[str]]]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    out = []
    for ax in kept[-1].axes:
        ax.figure.canvas.draw()
        out.append((ax, [t.get_text() for t in ax.get_yticklabels() if t.get_text()]))
    return out


def test_y3_levels_map_only_its_own_series() -> None:
    _, series = apply_levels(
        [1, 2, 3],
        [("l", [10.0, 20.0, 30.0]), ("y3", [1.0, 0.0, 2.0]), ("y2", [5.0, 6.0, 7.0])],
        [False, False, True],
        {"values": [1.0, 2.0, 3.0], "labels": ["p", "q", "r"]},
        {"values": [10.0, 20.0, 30.0], "labels": ["a", "b", "c"]},
        None,
        [([False, True, False], {"values": [1.0, 0.0, 2.0], "labels": ["a", "b", "c"]})],
    )
    assert list(series[0][1]) == [0.0, 1.0, 2.0]  # the left axis' own levels
    assert list(series[1][1]) == [0.0, 1.0, 2.0]  # Y3: its own levels
    assert list(series[2][1]) == [5.0, 6.0, 7.0]  # Y2 untouched


def test_the_export_labels_the_y3_axis_with_its_levels(monkeypatch: pytest.MonkeyPatch) -> None:
    ticks = _ticks(monkeypatch, BODY)
    assert ["a", "b", "10"] in [names for _, names in ticks]
    ys = [list(ln.get_ydata()) for ax, _ in ticks for ln in ax.lines]
    assert [1.0, 0.0, 2.0, 1.0] in ys  # codes at their levels
    assert [10.0, 20.0, 30.0, 40.0] in ys  # the left curve is not a category


def test_y2_category_survives_a_y3_axis(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {**BODY, "y2_cat": {"values": [5.0, 7.0, 9.0], "labels": ["lo", "mid", "hi"]}}
    names = [n for _, n in _ticks(monkeypatch, body)]
    assert ["lo", "mid", "hi"] in names
    assert ["a", "b", "10"] in names


def test_a_bad_y3_levels_request_is_refused() -> None:
    body = {**BODY, "y_axes": [{"keys": [1], "cat": {"values": [1.0], "labels": []}}]}
    assert client.post("/api/export/figure", json=body).status_code == 422
