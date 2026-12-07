"""Line transparency (plan item 55): screen == export, the BACKEND half.

``frontend/src/lib/lineAlphaFixture.test.ts`` records in ``line_alpha.json`` per style the
request the app sends and the opacity the canvas strokes the line with (symbols opaque). Each
request is posted to the real route and the saved matplotlib line must carry the same opacity,
with opaque symbols.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_rgba

from quantized.app import app
from quantized.calc.figure_line_alpha import apply_line_alpha, line_alpha

client = TestClient(app)
FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "line_alpha.json"
DOC = json.loads(FIXTURE.read_text("utf-8"))
CASES = DOC["cases"]


def _line(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real_save = matplotlib.figure.Figure.savefig

    def save(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real_save(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", save)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    lines = kept[-1].axes[0].get_lines()
    shown = [ln for ln in lines if not str(ln.get_label()).startswith("_")]
    (line,) = shown
    return line


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_export_strokes_with_the_canvas_opacity(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    if case["request"]["series_styles"][0].get("bars"):  # no Line2D stroke: just export
        assert client.post("/api/export/figure", json=case["request"]).status_code == 200
        return
    line = _line(monkeypatch, case["request"])
    want = case["canvas"]
    assert to_rgba(line.get_color())[3] == pytest.approx(want["line_opacity"], abs=1e-9)
    if want["symbols_opaque"] and line.get_marker() not in (None, "None", ""):
        face, edge = line.get_markerfacecolor(), line.get_markeredgecolor()
        for c in (face, edge):
            if c not in ("none", "auto"):
                assert to_rgba(c)[3] == 1.0


def test_unfaded_requests_leave_the_line_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if c["name"] == "an unstyled line is as before")
    assert "line_alpha" not in case["request"]["series_styles"][0]
    line = _line(monkeypatch, case["request"])
    assert len(to_rgba(line.get_color())) == 4 and to_rgba(line.get_color())[3] == 1.0


def test_validation_matches_the_canvas() -> None:
    assert line_alpha({"line_alpha": 0}) == 0.0
    assert line_alpha({"line_alpha": 0.4}) == 0.4
    assert line_alpha({"line_alpha": 1}) is None
    assert line_alpha({"line_alpha": -0.1}) is None
    assert line_alpha({"line_alpha": "0.5"}) is None
    assert line_alpha({"line_alpha": True}) is None
    assert line_alpha({"line_alpha": 0.5, "bars": True}) is None


def test_the_legend_handle_fades_the_line_not_the_marker() -> None:
    ax = matplotlib.figure.Figure().subplots()
    (line,) = ax.plot([0, 1, 2], [0, 1, 0], marker="o", color="#3366cc", label="s")
    apply_line_alpha(line, {"line_alpha": 0.3})
    handle = ax.legend().legend_handles[0]
    assert to_rgba(handle.get_color())[3] == pytest.approx(0.3)
    assert to_rgba(handle.get_markerfacecolor())[3] == 1.0
