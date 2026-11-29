"""Item 20 / #1276: the plot title's and the legend's font on the statistics facet grids.

The box / violin / strip grid, the bar grid, the item 20 variants (a histogram split by a group,
which draws a legend per panel) and the marginal grid take ``text_fonts`` (size in POINTS) like
every other facet layout: each panel's title and the figure title use the title font, each drawn
legend the legend font. The request the Stat Stage builds for the same fonts is pinned by
``Stage/statFacetTextFonts.test.tsx`` against ``tests/fixtures/wire/stat_facet_text_fonts.json``.
A request with no ``text_fonts`` is unchanged.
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
WIRE = Path(__file__).parent / "fixtures" / "wire"
FONTS = json.loads((WIRE / "stat_facet_text_fonts.json").read_text(encoding="utf-8"))["text_fonts"]
DIST3 = json.loads((WIRE / "stat_dist3_facets.json").read_text(encoding="utf-8"))["cases"]
G1, G2 = [1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]


def _panels(kind: str, **extra: Any) -> list[dict[str, Any]]:
    return [
        {"label": s, "kind": kind, "data": [G1, G2], "labels": ["a", "b"], **extra}
        for s in ("S1", "S2")
    ]


BOX = {"kind": "box", "data": [G1, G2], "labels": ["a", "b"], "fmt": "svg", "title": "Main",
       "facets": _panels("box")}
BARS = {
    "groups": ["a", "b"], "series": ["m1", "m2"], "values": [[1, 2], [3, 4]], "fmt": "svg",
    "title": "Main",
    "facets": [
        {"label": s, "groups": ["a", "b"], "series": ["m1", "m2"], "values": [[1, 2], [3, 4]]}
        for s in ("S1", "S2")
    ],
}
HIST = {**DIST3["facetStackBySplit"]["request"], "title": "Main"}
MARGINAL = {
    "kind": "marginal", "data": [G1, G2], "labels": ["x", "y"], "fmt": "svg", "title": "Main",
    "facets": [{"label": s, "kind": "marginal", "data": [G1, G2], "labels": ["x", "y"],
                "marginal": {"kind": "histogram"}} for s in ("S1", "S2")],
}
CASES = {
    "box": ("/api/export/statplot-figure", BOX, False),
    "bars": ("/api/export/categorical-figure", BARS, True),
    "histogram": ("/api/export/statplot-figure", HIST, True),
    "marginal": ("/api/export/statplot-figure", MARGINAL, False),
}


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
    return kept[0]


def _is(text: Any, want: dict[str, Any]) -> bool:
    return (
        text.get_fontsize() == pytest.approx(want["size"])
        and (text.get_fontweight() == "bold") is bool(want.get("bold"))
        and (text.get_fontstyle() == "italic") is bool(want.get("italic"))
    )


def _titled(fig: Any) -> list[Any]:
    return [ax.title for ax in fig.axes if ax.get_title()]


@pytest.mark.parametrize("name", list(CASES))
def test_titles_take_the_title_font(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, {**body, "text_fonts": FONTS})
    titles = _titled(fig)
    assert len(titles) == 2  # one per panel
    assert all(_is(t, FONTS["title"]) for t in titles), name
    assert _is(fig._suptitle, FONTS["title"])


@pytest.mark.parametrize("name", [n for n, c in CASES.items() if c[2]])
def test_drawn_legends_take_the_legend_font(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, {**body, "text_fonts": FONTS})
    legends = [ax.get_legend() for ax in fig.axes if ax.get_legend()]
    assert legends, name
    for lg in legends:
        assert lg.get_texts() and all(_is(t, FONTS["legend"]) for t in lg.get_texts())


@pytest.mark.parametrize("name", list(CASES))
def test_without_fonts_the_preset_is_kept(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, body)
    assert not any(_is(t, FONTS["title"]) for t in _titled(fig))
    assert all(t.get_fontstyle() == "normal" for t in _titled(fig))


@pytest.mark.parametrize("name", ["box", "bars"])
def test_a_large_title_does_not_overlap_the_plots(
    monkeypatch: pytest.MonkeyPatch, name: str,
) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, {**body, "text_fonts": {"title": {"size": 40}}})
    renderer = fig.canvas.get_renderer()
    sup = fig._suptitle.get_window_extent(renderer)
    for ax in fig.axes:
        top = ax.get_window_extent(renderer).y1 - 1
        assert sup.y0 >= top, name  # the figure title clears every panel
        assert ax.title.get_window_extent(renderer).y0 >= top, name  # a panel title clears its plot


def test_the_wire_rejects_a_malformed_font() -> None:
    url, body, _ = CASES["box"]
    assert client.post(url, json={**body, "text_fonts": {"title": {"size": 0}}}).status_code == 422
    assert client.post(url, json={**body, "text_fonts": {"axis": {"size": 9}}}).status_code == 422
