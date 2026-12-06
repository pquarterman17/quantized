"""A date or clock column on Y2, in a figure-page panel or in a facet: ticks and title as one plot.

The date Y axis of #1591 (``tests/test_export_date_y2.py``) drew its ticks, and dropped the raw "s"
from its title, on the figure route only. The Y2 title kept "(s)", and a page panel or a facet read
its Y (and Y2) as numbers. One rule now: the column's own flags decide, whichever route draws it.
Synthetic data only.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
_T0 = datetime(2026, 3, 1, 12, 0, tzinfo=UTC).timestamp()
_DS = {
    "time": [_T0 + 86400.0 * i for i in range(8)],
    "values": [[20.0 + i, 3600.0 * (9 + i), 5.0 * i] for i in range(8)],
    "labels": ["Temp", "At", "Level"],
    "units": ["C", "s", "mm"],
    "metadata": {"time_is_datetime": True, "time_columns": {"At": "clock"}},
}


def _figures(monkeypatch: pytest.MonkeyPatch, path: str, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post(path, json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _fig(**extra: Any) -> dict[str, Any]:
    return {"dataset": _DS, "fmt": "svg", **extra}


def _page(figure: dict[str, Any]) -> dict[str, Any]:
    return {"rows": 1, "cols": 1, "fmt": "svg", "panels": [{"row": 0, "col": 0, "figure": figure}]}


def _labels(ax: Any, side: str = "y") -> list[str]:
    ax.figure.canvas.draw()
    ticks = ax.get_yticklabels() if side == "y" else ax.get_xticklabels()
    return [t.get_text() for t in ticks if t.get_text()]


def _is_clock(labels: list[str]) -> bool:
    return bool(labels) and all(len(t) >= 4 and ":" in t and "2026" not in t for t in labels)


def test_the_y2_title_of_a_date_axis_drops_the_raw_seconds(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figures(monkeypatch, "/api/export/figure", _fig(y_keys=[0, 1], y2_keys=[1]))
    assert fig.axes[1].get_ylabel() == "At"
    assert _is_clock(_labels(fig.axes[1]))
    assert fig.axes[0].get_ylabel() == "Temp (C)"


def test_a_number_y2_keeps_its_unit(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figures(monkeypatch, "/api/export/figure", _fig(y_keys=[0, 2], y2_keys=[2]))
    assert fig.axes[1].get_ylabel() == "Level (mm)"


def test_a_clock_column_in_a_page_panel_reads_as_a_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figures(monkeypatch, "/api/export/figure-page", _page(_fig(y_keys=[1])))
    ax = fig.axes[0]
    assert _is_clock(_labels(ax)), _labels(ax)
    assert all(t.startswith("2026-03-") for t in _labels(ax, "x"))
    assert ax.get_ylabel() == "At"


def test_a_clock_on_y2_of_a_page_panel_reads_as_a_clock(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figures(monkeypatch, "/api/export/figure-page", _page(_fig(y_keys=[0, 1], y2_keys=[1])))
    y2 = fig.axes[-1]  # the twin axis is added after the panel's own
    assert _is_clock(_labels(y2)), _labels(y2)
    assert y2.get_ylabel() == "At"


def test_a_facet_reads_a_clock_y_and_a_date_x(monkeypatch: pytest.MonkeyPatch) -> None:
    xs = _DS["time"]
    facets = [
        {"label": lv, "x": xs, "series": [{"label": "At", "y": [row[1] for row in _DS["values"]]}]}
        for lv in ("a", "b")
    ]
    fig = _figures(monkeypatch, "/api/export/figure", _fig(y_keys=[1], facets=facets))
    first = fig.axes[0]
    assert _is_clock(_labels(first)), _labels(first)
    bottom = [a for a in fig.axes if _labels(a, "x")]
    assert bottom and all(t.startswith("2026-03-") for t in _labels(bottom[0], "x"))
