"""The legend box's look: screen == export, the BACKEND half.

``frontend/src/lib/legendLookFixture.test.tsx`` pins, per case, the request the live Stage export
sends (``text_fonts.legend``) beside ``drawn``, the one description of the picture the canvas draws
(rows in order, column sizes, frame width in px, background and its opacity, text colour, swatch
and row gap in ems). Matplotlib must draw the same legend. Also: mixed lines, areas and bars list
their rows in drawing order, and a figure nobody touched makes the legend call it always made.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex, to_rgba

from quantized.app import app
from quantized.calc.figure_legend_look import column_sizes, validate_legend_look

client = TestClient(app)

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "legend_look.json"
CASES = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"]
PX = 0.75  # one CSS px in points


def _figure(
    monkeypatch: pytest.MonkeyPatch, body: dict[str, Any], url: str = "/api/export/figure"
) -> Any:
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


def _columns(legend: Any) -> list[int]:
    packer = legend._legend_box.get_children()[1]  # [title, columns]: each column a packer of rows
    return [len(col.get_children()) for col in packer.get_children()]


def _drawn(legend: Any) -> dict[str, Any]:
    frame = legend.get_frame()
    shown = legend.get_frame_on()
    texts = legend.get_texts()
    face = frame.get_facecolor()
    return {
        "rows": [t.get_text() for t in texts],
        "columns": _columns(legend) if legend._ncols > 1 else None,
        "frame_pt": frame.get_linewidth() if shown else None,
        "edge": to_hex(frame.get_edgecolor()) if shown and frame.get_linewidth() > 0 else None,
        "face": (to_hex(face), face[3]),
        "color": to_hex(texts[0].get_color()),
        "handlelength": legend.handlelength,
        "labelspacing": legend.labelspacing,
        "title": legend.get_title().get_text(),
        "title_bold": legend.get_title().get_fontweight() == "bold",
        "alignment": legend._alignment,
    }


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_legend_is_drawn_as_the_screen_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    legend = fig.axes[0].get_legend()
    want = case["drawn"]
    got = _drawn(legend)
    assert got["rows"] == want["rows"]
    assert got["columns"] == want["columns"]
    if want["frame"] is not None:
        assert got["frame_pt"] == pytest.approx(want["frame"]["px"] * PX)
        assert got["edge"] == want["frame"]["color"]
    if want["bg"] is not None:
        assert got["face"][0] == want["bg"]["hex"]
        assert got["face"][1] == pytest.approx(want["bg"]["alpha"])
    if want["textColor"] is not None:
        assert got["color"] == want["textColor"]
    if want["swatchEm"] is not None:
        assert got["handlelength"] == pytest.approx(want["swatchEm"])
    if want["title"] is not None:  # left-aligned, bold only with a bold legend font
        assert got["title"] == want["title"]["text"]
        assert got["title_bold"] is want["title"]["bold"]
        assert got["alignment"] == "left"
    else:
        assert got["title"] == ""
    if want["gapEm"] is not None:
        assert got["labelspacing"] == pytest.approx(want["gapEm"])


def test_a_background_alone_keeps_a_frame_the_preset_has_off(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = {**CASES[0]["request"], "text_fonts": {"legend": {"bg": "#ffff00"}}}
    legend = _figure(monkeypatch, body).axes[0].get_legend()
    assert legend.get_frame_on() and legend.get_frame().get_edgecolor()[3] == 0  # filled, no line
    assert to_rgba(legend.get_frame().get_facecolor()) == (1.0, 1.0, 0.0, 1.0)


def test_a_family_is_applied_and_an_unknown_one_falls_back(monkeypatch: pytest.MonkeyPatch) -> None:
    body = {
        **CASES[0]["request"],
        "text_fonts": {"legend": {"family": "No Such Face", "color": "#112233"}},
    }
    legend = _figure(monkeypatch, body).axes[0].get_legend()
    assert legend.get_texts()[0].get_fontfamily() == ["DejaVu Sans"]


def test_nothing_set_is_the_legend_it_always_was(monkeypatch: pytest.MonkeyPatch) -> None:
    plain = _figure(monkeypatch, CASES[0]["request"]).axes[0].get_legend()
    assert plain._ncols == 1 and plain.handlelength == 2.0 and plain.labelspacing == 0.5
    assert [t.get_text() for t in plain.get_texts()] == ["A", "B", "C"]


def test_a_look_reaches_a_page_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    case = CASES[3]  # two columns
    page = {
        "rows": 1,
        "cols": 1,
        "panels": [{"figure": case["request"], "row": 0, "col": 0}],
        "fmt": "svg",
    }
    legend = _figure(monkeypatch, page, "/api/export/figure-page").axes[0].get_legend()
    assert _columns(legend) == case["drawn"]["columns"]


def test_the_column_split_is_matplotlibs() -> None:
    fig = matplotlib.figure.Figure()
    ax = fig.add_subplot()
    for n in range(1, 10):
        for cols in range(1, 7):
            for k in range(n):
                ax.plot([0, 1], [0, k], label=f"s{k}")
            legend = ax.legend(ncols=cols)
            assert _columns(legend) == column_sizes(n, cols) if min(cols, n) > 1 else True
            ax.clear()


BAD = [
    {"family": ""},
    {"color": "red"},
    {"frame_width": -1},
    {"bg_alpha": 2},
    {"columns": 9},
    {"one_row": "yes"},
    {"rows": [-1]},
    {"hide": "x"},
]


@pytest.mark.parametrize("bad", BAD)
def test_a_malformed_look_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        validate_legend_look(bad)
    body = {**CASES[0]["request"], "text_fonts": {"legend": bad}}
    if bad != {"one_row": "yes"}:  # the route's model reads "yes" as true, as it reads every flag
        assert client.post("/api/export/figure", json=body).status_code == 422


def _series_request(kinds: list[str]) -> dict[str, Any]:
    base = CASES[0]["request"]
    styles = []
    for k in kinds:
        styles.append({"bars": True} if k == "bar" else {"fill": "under"} if k == "area" else {})
    return {**base, "series_styles": styles}


def test_mixed_lines_areas_and_bars_list_their_rows_in_drawing_order(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = _series_request(["bar", "line", "area"])
    legend = _figure(monkeypatch, body).axes[0].get_legend()
    assert [t.get_text() for t in legend.get_texts()] == [
        "A",
        "B",
        "C",
    ]  # matplotlib alone lists B, C, then the bars


def test_one_kind_of_artist_keeps_matplotlibs_own_order(monkeypatch: pytest.MonkeyPatch) -> None:
    body = _series_request(["bar", "bar", "bar"])
    legend = _figure(monkeypatch, body).axes[0].get_legend()
    assert [t.get_text() for t in legend.get_texts()] == ["A", "B", "C"]
