"""Fill under the curves of a waterfall, the export half (``calc.figure_waterfall_fill``)."""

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
            "time": [1, 2, 3], "values": [[1, 4], [2, 5], [3, 6]], "labels": ["A", "B"],
            "units": ["", ""], "metadata": {},
        },
        "y_keys": [0, 1], "fmt": "png", "dpi": 80, "waterfall_offsets": [0, 5],
        "overrides": {"waterfall_fill": True}, **extra,
    }


def _rendered(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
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


def test_the_first_curve_is_in_front_and_each_is_filled_in_the_axes_background(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    ax = _rendered(monkeypatch, _body()).axes[0]
    lines = ax.get_lines()
    fills = [c for c in ax.collections if hasattr(c, "get_facecolor")]
    assert len(lines) == len(fills) == 2
    z = [lines[0], fills[0], lines[1], fills[1]]
    assert [a.get_zorder() for a in z] == sorted((a.get_zorder() for a in z), reverse=True)
    for f in fills:
        assert tuple(f.get_facecolor()[0]) == pytest.approx(tuple(ax.get_facecolor()))


def test_without_the_override_nothing_changes(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _body()
    body["overrides"] = {}
    ax = _rendered(monkeypatch, body).axes[0]
    assert not [c for c in ax.collections if hasattr(c, "get_facecolor")]
    assert len({ln.get_zorder() for ln in ax.get_lines()}) == 1
