"""An axis title Origin hides draws no title in the export (F-330), the BACKEND half.

``frontend/src/lib/hiddenAxisTitlesFixture.test.ts`` pins, per case, what the canvas draws for
each axis title beside the exact request the real Export figure command sends (a hidden title
travels as one space). matplotlib must draw the same: no title for a blank one, the typed text
for a typed one, and the column-derived label only where the case says ``auto``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "hidden_axis_titles.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
IDS = [c["name"] for c in CASES]


def _labels(monkeypatch: pytest.MonkeyPatch, url: str, body: dict[str, Any]) -> dict[str, str]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post(url, json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    assert kept, "no figure was saved"
    axes = kept[-1].axes
    out = {"x": axes[0].get_xlabel().strip(), "y": axes[0].get_ylabel().strip()}
    if len(axes) > 1:  # the twin axis of a double-Y figure
        out["y2"] = axes[1].get_ylabel().strip()
    return out


def _check(case: dict[str, Any], got: dict[str, str]) -> None:
    for axis, want in case["shown"].items():
        if want == "auto":
            assert got[axis] != "", (case["name"], axis)
        else:
            assert got[axis] == want, (case["name"], axis, got)


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_export_titles_are_the_screens(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    _check(case, _labels(monkeypatch, "/api/export/figure", case["request"]))


@pytest.mark.parametrize("case", CASES, ids=IDS)
def test_page_panel_titles_are_the_screens(
    case: dict[str, Any], monkeypatch: pytest.MonkeyPatch
) -> None:
    panel = {"figure": case["request"], "row": 0, "col": 0}
    page = {"rows": 1, "cols": 1, "fmt": "svg", "panels": [panel]}
    _check(case, _labels(monkeypatch, "/api/export/figure-page", page))
