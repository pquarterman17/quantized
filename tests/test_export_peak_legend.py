"""The exported legend samples the peak markers as dots, like the screen's
(``frontend/src/components/Stage/PlotLegend.peaks.test.tsx``). The series style
is the one ``lib/figureSpecOverlays.ts`` sends for the "peaks" overlay."""

from __future__ import annotations

from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)


def test_the_peak_markers_legend_sample_has_no_line(monkeypatch: pytest.MonkeyPatch) -> None:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    body = {
        "dataset": {
            "time": [0.0, 1.0, 2.0],
            "values": [[1.0, None], [3.0, 3.0], [1.0, None]],
            "labels": ["I", "peaks"],
            "units": ["", ""],
            "metadata": {},
        },
        "y_keys": [0, 1],
        "series_styles": [
            None,
            {"legend": "peaks", "line": "none", "marker": True, "marker_size": 8},
        ],
        "overrides": {"legend": {"show": True}},
        "fmt": "svg",
    }
    r = client.post("/api/export/figure", json=body)
    assert r.status_code == 200, r.text
    legend = next(ax.get_legend() for ax in kept[-1].axes if ax.get_legend() is not None)
    assert [t.get_text() for t in legend.get_texts()] == ["I", "peaks"]
    data, peaks = legend.get_lines()
    assert data.get_linestyle() == "-"
    assert peaks.get_linestyle() == "None"
    assert peaks.get_marker() == "o"
