"""An x-break row's title and legend, and a facet panel's legend, with the plot's fonts.

BACKEND half. ``frontend/src/components/Stage/MultiPanelStage.panelText.test.tsx`` draws the
real panels and builds the Stage's export request, and pins both as
``tests/fixtures/wire/panel_text.json``. This file renders each request and reads the text back
out of the figure: the title and the legend rows are the screen's, and a font is the screen's
CSS px times 0.75 in points.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

import matplotlib
import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_styles import figure_style

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "panel_text.json").read_text("utf-8")
)["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


def _px_to_pt(px: str) -> float:
    match = re.fullmatch(r"([\d.]+)px", px)
    assert match, px
    return float(match.group(1)) * 0.75


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_figure_says_what_the_canvas_says(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    screen = case["screen"]
    legends = [ax.get_legend() for ax in fig.axes if ax.get_legend() is not None]
    drawn = [[t.get_text() for t in legend.get_texts()] for legend in legends]
    assert drawn == screen["legends"]
    for legend in legends:
        sizes = {round(t.get_fontsize(), 3) for t in legend.get_texts()}
        css = screen["legendPx"][0]
        less = re.fullmatch(r"calc\(var\(--font-size\) - ([\d.]+)px\)", css)
        if less:
            # no legend font set: the screen draws its legend size minus N px, the export the
            # preset's legend size minus the same N in points (2 pt = 2.667 px)
            preset = figure_style(case["request"]["style"]).legend_font_size
            assert round(float(less.group(1)) * 0.75, 2) == 2.0
            assert sizes == {round(max(6.0, preset - 2), 3)}
        else:
            assert sizes == {round(_px_to_pt(screen["legendPx"][0]), 3)}
    if screen["titles"]:
        sup = fig._suptitle
        assert sup is not None
        assert [sup.get_text()] == [t["text"] for t in screen["titles"]]
        assert round(sup.get_fontsize(), 3) == round(_px_to_pt(screen["titles"][0]["size"]), 3)
