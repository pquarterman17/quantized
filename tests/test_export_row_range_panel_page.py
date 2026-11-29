"""Per-panel row windows on "Export page" -- screen == export, the BACKEND half.

``frontend/src/lib/rowRangePanelPageFixture.test.ts`` drives the real "Export page" command and pins
the request in ``row_range_panel_page.json``: sheet d1 (x = row, y = 2 * row) feeds panels 1 and 2,
sheet d2 (x = row, y = 3 * row + 1) feeds panel 3; the plot's window is rows 0-99, panel 2 has
its own rows 5-9 and panel 3 its own rows 20-43. The rendered page must draw, in each panel,
exactly a numpy selection of that panel's own sheet rows.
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

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "row_range_panel_page.json"
CASE = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"][0]


def _drawn_panels(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[np.ndarray]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure-page", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return [np.asarray(ax.lines[0].get_xydata(), dtype=float) for ax in kept[-1].axes if ax.lines]


def test_each_panel_draws_exactly_its_own_sheets_window_rows(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    panels = _drawn_panels(monkeypatch, CASE["request"])
    row = np.arange(200)
    selections = [
        (row[0:100], 2.0 * row[0:100]),  # the plot's window, on the plot's sheet
        (row[5:10], 2.0 * row[5:10]),  # panel 2's own window beats the plot's
        (row[20:44], 3.0 * row[20:44] + 1),  # panel 3: its own sheet's rows, not d1's
    ]
    assert len(panels) == 3
    for xy, (x, y) in zip(panels, selections, strict=True):
        assert xy[:, 0] == pytest.approx(x)
        assert xy[:, 1] == pytest.approx(y)
    for xy, want in zip(panels, CASE["want"]["panels"], strict=True):
        assert xy[:, 0] == pytest.approx(want["x"])
        assert xy[:, 1] == pytest.approx(want["y"])
