"""The legend and plot-title font (size / bold / italic): screen == export, the BACKEND half.

``frontend/src/lib/textFontsFixture.test.tsx`` pins, per case, the request the live Stage
export sends (``text_fonts``, size in POINTS) beside what the screen draws; matplotlib must
draw the legend entries, the legend header and the plot title the same way. The
secondary-axis case rebuilds the legend after the override sweep
(``calc.figure_y2._combined_legend``), so it would lose the font without its own hook.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_styles import figure_style
from quantized.calc.figure_text_fonts import validate_text_fonts

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "text_fonts.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, url: str, body: dict[str, Any]) -> Any:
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
    return kept[0]


def _check(fig: Any, drawn: dict[str, Any], style: str) -> None:
    preset = figure_style(style)
    ax = fig.axes[0]
    legend = ax.get_legend()
    assert legend is not None and legend.get_texts(), "the figure draws a legend"
    assert ax.get_title(), "the figure draws a title"
    for name, texts, preset_size in (
        ("legend", legend.get_texts(), preset.legend_font_size),
        ("title", [ax.title], preset.title_font_size),
    ):
        want = drawn[name]
        for text in texts:
            # `drawn` is points already (the canvas px x 0.75 happened on the wire).
            size = want["size"] if want["size"] is not None else preset_size
            assert text.get_fontsize() == pytest.approx(size), name
            assert (text.get_fontweight() == "bold") is want["bold"], name
            assert (text.get_fontstyle() == "italic") is want["italic"], name


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_legend_and_title_are_drawn_as_the_screen_draws_them(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    body = case["request"]
    _check(_figure(monkeypatch, "/api/export/figure", body), case["drawn"], body["style"])


def test_a_page_panel_draws_the_same_fonts(monkeypatch: pytest.MonkeyPatch) -> None:
    case = CASES[1]
    panel = {"figure": case["request"], "row": 0, "col": 0}
    page = {"rows": 1, "cols": 1, "panels": [panel], "fmt": "svg"}
    _check(_figure(monkeypatch, "/api/export/figure-page", page), case["drawn"], "default")


BAD = [{"legend": {"size": 0}}, {"title": {"size": 500}}, {"axis": {}}, [], {"legend": 3}]


@pytest.mark.parametrize("bad", BAD)
def test_a_malformed_text_font_is_refused(bad: Any) -> None:
    with pytest.raises(ValueError):
        validate_text_fonts(bad)


def test_the_route_rejects_a_bad_size() -> None:
    body = {**CASES[1]["request"], "text_fonts": {"legend": {"size": -3}}}
    assert client.post("/api/export/figure", json=body).status_code == 422
