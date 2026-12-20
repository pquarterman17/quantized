"""The corner where the last X number meets the second Y axis' lowest level (item 54).

On a plot with a second Y axis, the X number at the right end of its axis and the Y2 number at the
bottom end lie on the same corner, as the left corner's X and Y numbers do
(``calc.figure_tick_fit``).
A category Y2 puts a level name exactly on the frame's bottom edge, so it used to stand against
the X number. They keep at least 2 pt apart; a figure with no such corner is written as before.
"""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def _body(**extra: Any) -> dict[str, Any]:
    return {
        "dataset": {
            "time": [1.0, 2.0, 3.0, 4.0, 5.0, 6.0],
            "values": [
                [10.0, 0.0],
                [14.0, 1.0],
                [18.0, 2.0],
                [22.0, 1.0],
                [25.0, 2.0],
                [31.0, 0.0],
            ],
            "labels": ["Current", "Grade"],
            "units": ["A", ""],
            "metadata": {"x_column_name": "Run"},
            "cat_levels": {"1": ["low", "medium", "high"]},
        },
        "fmt": "png",
        "dpi": 300,
        "y_keys": [0, 1],
        "y2_keys": [1],
        "y2_cat": {"values": [0.0, 1.0, 2.0], "labels": ["low", "medium", "high"]},
        **extra,
    }


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _corner_gap_pt(fig: Any) -> float:
    """The shortest distance in points between the last X number and the lowest Y2 name."""
    fig.canvas.draw()
    rend = fig.canvas.get_renderer()
    ax, twin = fig.axes[0], fig.axes[1]
    six = next(t for t in ax.get_xticklabels() if t.get_text() == "6").get_window_extent(rend)
    low = next(t for t in twin.get_yticklabels() if t.get_text() == "low").get_window_extent(rend)
    dx = max(low.x0 - six.x1, six.x0 - low.x1, 0.0)
    dy = max(low.y0 - six.y1, six.y0 - low.y1, 0.0)
    return float((dx * dx + dy * dy) ** 0.5 * 72.0 / fig.dpi)


def test_the_lowest_y2_name_keeps_clear_of_the_last_x_number(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fig = _figure(monkeypatch, _body())
    assert _corner_gap_pt(fig) >= 2.0
    names = [t.get_text() for t in fig.axes[1].get_yticklabels() if t.get_text()]
    assert names == ["low", "medium", "high"]  # nothing dropped


def test_a_figure_with_no_such_corner_is_untouched(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body()
    del body["y2_cat"]
    body["dataset"]["values"] = [[v[0], v[1] * 10 + 5.0] for v in body["dataset"]["values"]]
    del body["dataset"]["cat_levels"]
    fig = _figure(monkeypatch, body)
    fig.canvas.draw()
    twin = fig.axes[1]
    assert {t.get_verticalalignment() for t in twin.get_yticklabels()} <= {
        "center",
        "center_baseline",
    }


def test_a_long_x_number_inside_the_axis_stays_centred_on_its_tick(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """-50000 on a 2.5 in M(H) figure reaches the corner from a tick well inside the frame: moved
    by half its width it read as another field. The Y number gives way instead."""
    field = [-60000.0 + 3000.0 * i for i in range(41)]
    body = {
        "dataset": {
            "time": field, "values": [[h / 6e7] for h in field], "labels": ["Moment"],
            "units": ["emu"], "metadata": {"x_column_name": "Field", "x_column_unit": "Oe"},
        },
        "fmt": "png", "dpi": 300, "y_keys": [0], "width_in": 2.5, "height_in": 1.875,
    }
    fig = _figure(monkeypatch, body)
    ax, rend = fig.axes[0], fig.canvas.get_renderer()
    labels = [t for t in ax.xaxis.get_ticklabels() if t.get_visible() and t.get_text().strip()]
    assert any("50000" in t.get_text() for t in labels)
    for t in labels:
        bb = t.get_window_extent(rend)
        tick = ax.transData.transform((t.get_position()[0], 0.0))[0]
        assert abs((bb.x0 + bb.x1) / 2 - tick) < 2.0, t.get_text()
