"""Wave 24 stat-plots3: the fonts of a FLAT statistics figure, a lone histogram's count-axis
break, and the X-axis break a statistics plot never draws.

* Fonts: the flat box, bar, histogram, half-violin / lollipop and marginal figures take
  ``text_fonts`` (points) like the facet grids since #1297: the plot title and every drawn
  legend, the marginal's corner key included. The request the Stat Stage builds for the same
  fonts is pinned against ``fixtures/wire/stat_facet_text_fonts.json`` by
  ``Stage/statFlatTextFonts.test.tsx``.
* A lone histogram with no fit breaks its count axis like a split one. Every bar top is read
  back through ``ax.transData`` against the position written out from the definition (the kept
  coordinate plus the gap), and the fit makes the axis a density, which stays refused.
* The X rows of the Axis dialog break the line plot as panels; a statistics plot has one frame,
  so ``x_breaks`` on a request is a 422 with the reason the controls give
  (``fixtures/wire/stat_x_breaks.json`` pins both).
"""

from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.statplots import histogram_multi
from quantized.calc.statplots_breaks import value_axis, value_position, x_break_refusal
from quantized.calc.statplots_hist_breaks import hist_tops, hist_value_domain

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
FONTS = json.loads((WIRE / "stat_facet_text_fonts.json").read_text(encoding="utf-8"))["text_fonts"]
OPTIONS = json.loads((WIRE / "stat_dist2_options.json").read_text(encoding="utf-8"))
XBREAK = json.loads((WIRE / "stat_x_breaks.json").read_text(encoding="utf-8"))
STAT = "/api/export/statplot-figure"
CAT = "/api/export/categorical-figure"
G1, G2 = [1.0, 2.0, 3.5, 4.0, 5.5], [2.0, 3.0, 4.5, 6.0, 7.5]

BOX = {"kind": "box", "data": [G1, G2], "labels": ["a", "b"], "fmt": "svg", "title": "Main"}
BARS = {
    "groups": ["a", "b"], "series": ["m1", "m2"], "values": [[1, 2], [3, 4]], "fmt": "svg",
    "title": "Main",
}
HIST = {"kind": "histogram", "data": [G1, G2], "labels": ["u", "v"], "bins": 4, "fmt": "svg",
        "title": "Main"}
LOLLI = {
    "kind": "lollipop", "data": [G1, G2], "labels": ["a", "b"], "fmt": "svg", "title": "Main",
    "dist3": {"type": "lollipop", "stat": "mean", "whisker": "sd", "horizontal": False,
              "sort": "none"},
}
MARGINAL = OPTIONS["marginal"]["colorSize"]["request"]
# name -> (route, request, whether the figure draws a legend)
CASES = {
    "box": (STAT, BOX, False),
    "bars": (CAT, BARS, True),
    "histogram": (STAT, HIST, True),
    "marginal": (STAT, {**MARGINAL, "title": "Main"}, True),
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


def _legends(fig: Any) -> list[Any]:
    out: list[Any] = []
    for ax in fig.axes:
        out += [a for a in ax.get_children() if hasattr(a, "get_texts")]
    return out


@pytest.mark.parametrize("name", list(CASES))
def test_a_flat_figure_takes_the_title_font(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, {**body, "text_fonts": FONTS})
    titles = [ax.title for ax in fig.axes if ax.get_title()]
    assert titles and all(_is(t, FONTS["title"]) for t in titles), name


@pytest.mark.parametrize("name", [n for n, c in CASES.items() if c[2]])
def test_every_drawn_legend_takes_the_legend_font(
    monkeypatch: pytest.MonkeyPatch, name: str,
) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, {**body, "text_fonts": FONTS})
    legends = _legends(fig)
    assert legends, name
    for lg in legends:  # the marginal's corner key is three legends added with add_artist
        assert lg.get_texts() and all(_is(t, FONTS["legend"]) for t in lg.get_texts()), name


def test_the_lollipop_figure_takes_both(monkeypatch: pytest.MonkeyPatch) -> None:
    fig = _figure(monkeypatch, STAT, {**LOLLI, "text_fonts": FONTS})
    ax = fig.axes[0]
    assert _is(ax.title, FONTS["title"])
    assert ax.get_legend() is not None  # the whisker key
    assert all(_is(t, FONTS["legend"]) for t in ax.get_legend().get_texts())


@pytest.mark.parametrize("name", list(CASES))
def test_without_fonts_the_preset_is_kept(monkeypatch: pytest.MonkeyPatch, name: str) -> None:
    url, body, _ = CASES[name]
    fig = _figure(monkeypatch, url, body)
    assert not any(_is(ax.title, FONTS["title"]) for ax in fig.axes if ax.get_title())
    assert all(ax.title.get_fontstyle() == "normal" for ax in fig.axes)


# ---- a lone histogram's count-axis break ------------------------------------------------------

LONE = [1.0, 1.5, 2.0, 2.2, 2.4, 2.6, 2.8, 3.0, 3.1, 3.3, 4.0, 4.2, 5.0, 5.1, 5.2, 5.3, 5.4, 6.0]
BREAKS = [[2.0, 4.0]]
LONE_REQ = {
    "kind": "histogram", "data": LONE, "bins": 5, "fmt": "svg",
    "dist3": {"type": "stack", "stack": False, "breaks": BREAKS},
}


def _fraction(v: float, breaks: list[list[float]], gap: float, d0: float, d1: float) -> float:
    def pos(x: float) -> float:
        out = x
        for lo, hi in breaks:
            out -= min(max(x - lo, 0.0), hi - lo)
            out += gap * min(max((x - lo) / (hi - lo), 0.0), 1.0)
        return out

    return (pos(v) - pos(d0)) / (pos(d1) - pos(d0))


def test_a_lone_histogram_puts_every_bar_top_where_the_definition_says(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    h = histogram_multi([np.asarray(LONE)], bins=5)
    tops = hist_tops(h, False, False)
    d0, d1 = hist_value_domain(tops, False)
    kept = (d1 - d0) - sum(hi - lo for lo, hi in BREAKS)
    assert max(tops) > BREAKS[0][1]  # the tallest bar rises through the seam
    fig = _figure(monkeypatch, STAT, LONE_REQ)
    ax = fig.axes[0]
    bars = [p for p in ax.patches if p.get_gid() == "hist-bar-0"]
    assert len(bars) == len(tops)
    box = ax.get_window_extent()
    for p, top in zip(bars, tops, strict=True):
        px = ax.transData.transform((p.get_x(), p.get_y() + p.get_height()))[1]
        frac = (px - box.y0) / box.height
        want = _fraction(top, BREAKS, 0.04 * kept, d0, d1)
        assert frac == pytest.approx(want, abs=2e-3), top
    axis = value_axis(BREAKS, (d0, d1))
    assert axis is not None
    want0 = _fraction(tops[0], BREAKS, 0.04 * kept, d0, d1)
    assert value_position(axis, tops[0]) == pytest.approx(want0)


def test_a_lone_histogram_notes_its_cut_values_and_a_plain_one_is_untouched() -> None:
    h = histogram_multi([np.asarray(LONE)], bins=5)
    inside = [t for t in hist_tops(h, False, False) if BREAKS[0][0] < t < BREAKS[0][1]]
    assert inside, "the fixture needs a bar top inside the cut"
    r = client.post(STAT, json=LONE_REQ)
    assert r.status_code == 200, r.text
    texts = ["".join(t.itertext()) for t in ET.fromstring(r.text).iter() if t.tag.endswith("text")]
    assert any("elided stretch" in t for t in texts)
    plain = client.post(STAT, json={k: v for k, v in LONE_REQ.items() if k != "dist3"})
    assert plain.status_code == 200 and "elided stretch" not in plain.text


def test_a_lone_histogram_with_a_fit_keeps_its_refusal() -> None:
    r = client.post(STAT, json={**LONE_REQ, "fit": "norm"})
    assert r.status_code == 422 and "density" in r.text


# ---- the X break a statistics plot never draws ------------------------------------------------


@pytest.mark.parametrize("kind", [k for k in XBREAK["byMode"] if k != "bar"])
def test_x_breaks_are_refused_with_the_reason_the_controls_give(kind: str) -> None:
    want = XBREAK["byMode"][kind]
    assert x_break_refusal(kind) == want
    body = {**(CASES.get("box")[1]), "kind": kind, "x_breaks": [[1.0, 2.0]]}  # type: ignore[index]
    r = client.post(STAT, json=body)
    assert r.status_code == 422 and r.json()["detail"] == want


def test_the_bar_export_refuses_x_breaks_too() -> None:
    r = client.post(CAT, json={**BARS, "x_breaks": [[1.0, 2.0]]})
    assert r.status_code == 422 and r.json()["detail"] == XBREAK["byMode"]["bar"]
    assert client.post(CAT, json=BARS).status_code == 200


def test_a_request_without_x_breaks_is_unchanged() -> None:
    assert client.post(STAT, json=BOX).status_code == 200
    assert client.post(STAT, json={**BOX, "x_breaks": []}).status_code == 200
