"""Legend and plot-title fonts on a facet grid, an x-break figure and a page facet cell.

``MultiPanelStage.textFonts.test.tsx`` (frontend) pins, per case, the request the real
builder sends (``text_fonts``, size in POINTS) beside what the screen draws. matplotlib
must draw the panel titles, the figure title and the legends with the same fields, and
a big title must shrink the plot, never overlap it.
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

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "text_fonts_layouts.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
FACETS = [c for c in CASES if c["layout"] == "facets"]
BREAKS = [c for c in CASES if c["layout"] == "break"]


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


def _same(text: Any, want: dict[str, Any], preset: float) -> None:
    size = want["size"] if want["size"] is not None else preset
    assert text.get_fontsize() == pytest.approx(size)
    assert (text.get_fontweight() == "bold") is want["bold"]
    assert (text.get_fontstyle() == "italic") is want["italic"]


def _suptitle(fig: Any) -> Any:
    sup = getattr(fig, "_suptitle", None)
    assert sup is not None, "the figure draws its title"
    return sup


@pytest.mark.parametrize("case", FACETS, ids=[c["name"] for c in FACETS])
def test_a_facet_grid_draws_the_fonts_the_screen_draws(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    body = case["request"]
    fig = _figure(monkeypatch, "/api/export/figure", body)
    drawn = case["drawn"]
    preset = figure_style(body["style"])
    plain = drawn["title"]["size"] is None
    for ax in fig.axes:
        # A panel's title is the facet level: the title font on screen, so the same here.
        if plain:
            assert not ax.title.get_fontstyle() == "italic"
        else:
            _same(ax.title, drawn["title"], preset.font_size)
        legend = ax.get_legend()
        assert legend is not None
        for text in legend.get_texts():
            _same(text, drawn["legend"], max(6.0, preset.legend_font_size - 2))
    if not plain:
        _same(_suptitle(fig), drawn["title"], preset.font_size)


@pytest.mark.parametrize("case", BREAKS, ids=[c["name"] for c in BREAKS])
def test_an_x_break_figure_draws_the_title_font_and_a_drawn_legend_font(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    body = case["request"]
    fig = _figure(monkeypatch, "/api/export/figure", body)
    _same(_suptitle(fig), case["drawn"]["title"], 12.0)
    # The UI's request names a legend override, which this renderer leaves undrawn;
    # without it the legend is drawn and carries the font.
    no_legend = {**body, "overrides": {k: v for k, v in body["overrides"].items() if k != "legend"}}
    legend = _figure(monkeypatch, "/api/export/figure", no_legend).axes[-1].get_legend()
    assert legend is not None
    for text in legend.get_texts():
        _same(text, case["drawn"]["legend"], 0.0)


def test_a_facet_cell_on_a_page_draws_the_same_fonts(monkeypatch: pytest.MonkeyPatch) -> None:
    case = FACETS[0]
    panel = {"figure": case["request"], "row": 0, "col": 0}
    page = {"rows": 1, "cols": 1, "panels": [panel], "fmt": "svg"}
    fig = _figure(monkeypatch, "/api/export/figure-page", page)
    drawn = case["drawn"]
    cells = [a for a in fig.axes if a.get_legend() is not None]
    assert len(cells) == 2
    for ax in cells:
        _same(ax.title, drawn["title"], 0.0)
        for text in ax.get_legend().get_texts():
            _same(text, drawn["legend"], 0.0)


def _height_in_figure(fig: Any, artist: Any) -> tuple[float, float]:
    fig.canvas.draw()
    box = artist.get_window_extent(fig.canvas.get_renderer())
    return box.y0, box.y1


@pytest.mark.parametrize("layout", ["facets", "break", "flat"])
def test_a_large_title_shrinks_the_plot_instead_of_overlapping_it(
    monkeypatch: pytest.MonkeyPatch, layout: str
) -> None:
    flat = json.loads((FIXTURE.parent / "text_fonts.json").read_text(encoding="utf-8"))["cases"][1]
    case = {"facets": FACETS[0], "break": BREAKS[0], "flat": flat}[layout]
    body = {**case["request"], "text_fonts": {"title": {"size": 60}}}
    fig = _figure(monkeypatch, "/api/export/figure", body)
    fig.canvas.draw()
    title = fig.axes[0].title if layout == "flat" else _suptitle(fig)
    y0, y1 = _height_in_figure(fig, title)
    assert y1 <= fig.bbox.height + 0.5, "the title stays on the page"
    top_of_axes = max(a.get_position().y1 * fig.bbox.height for a in fig.axes if a.get_visible())
    assert top_of_axes <= y0 + 0.5, "no axes content reaches into the title"
