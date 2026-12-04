"""The legends after the first, screen == export (the export half).

``frontend/src/lib/legendMoreFixture.test.tsx`` pins, per case, the request the live Stage export
sends (``text_fonts.legend.more``) beside ``drawn``: the rows of the first legend and each further
legend's rows, place, title, frame and columns. Matplotlib must draw the same boxes, the first one
staying ``ax.get_legend()``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.colors import to_hex

from quantized.app import app
from quantized.calc.figure_legend_more import MORE_ATTR, validate_more_legends

client = TestClient(app)
WIRE = Path(__file__).parent / "fixtures" / "wire"
CASES = json.loads((WIRE / "legend_more.json").read_text(encoding="utf-8"))["cases"]
PX = 0.75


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
    packer = legend._legend_box.get_children()[1]
    return [len(col.get_children()) for col in packer.get_children()]


def _boxes(ax: Any) -> list[Any]:
    return [a for a in ax.artists if getattr(a, MORE_ATTR, False)]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_further_legends_are_drawn_as_the_screen_draws_them(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _figure(monkeypatch, case["request"]).axes[0]
    want = case["drawn"]
    first = ax.get_legend()
    assert ([t.get_text() for t in first.get_texts()] if first else []) == want["first"]
    boxes = _boxes(ax)
    assert len(boxes) == len(want["more"])
    for box, w in zip(boxes, want["more"], strict=True):
        assert [t.get_text() for t in box.get_texts()] == w["rows"]
        assert (box.get_title().get_text() or None) == w["title"]
        anchor = ax.transAxes.inverted().transform(box.get_bbox_to_anchor().get_points()[0])
        assert anchor[0] == pytest.approx(w["at"][0])
        assert 1 - anchor[1] == pytest.approx(w["at"][1])
        if w["frame"] is not None:
            assert box.get_frame().get_linewidth() == pytest.approx(w["frame"]["px"] * PX)
            if w["frame"]["color"]:
                assert to_hex(box.get_frame().get_edgecolor()) == w["frame"]["color"]
        assert (_columns(box) if box._ncols > 1 else None) == w["columns"]
        if w["title"]:
            assert box._alignment == "left"


def test_the_first_legend_is_not_restyled_by_a_box_after_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    case = CASES[0]
    body = {**case["request"]}
    body["text_fonts"] = {
        "legend": {**body["text_fonts"]["legend"], "family": "DejaVu Serif", "color": "#cc0000"}
    }
    ax = _figure(monkeypatch, body).axes[0]
    assert to_hex(ax.get_legend().get_texts()[0].get_color()) == "#cc0000"
    own = _boxes(ax)[0].get_texts()[0]
    assert to_hex(own.get_color()) != "#cc0000"  # the second box has its own look, not the first's


def test_a_further_legend_reaches_a_page_panel(monkeypatch: pytest.MonkeyPatch) -> None:
    case = CASES[0]
    page = {
        "rows": 1,
        "cols": 1,
        "panels": [{"figure": case["request"], "row": 0, "col": 0}],
        "fmt": "svg",
    }
    ax = _figure(monkeypatch, page, "/api/export/figure-page").axes[0]
    assert len(_boxes(ax)) == 1


BAD = [
    {"more": "x"},
    {"more": [3]},
    {"more": [{"at": [0.1], "rows": [0]}]},
    {"more": [{"at": [0.1, 0.1], "rows": [-1]}]},
    {"more": [{"at": [0.1, 0.1], "rows": [0], "bg": "red"}]},
    {"more": [{"at": [0.1, 0.1], "rows": [0]}] * 7},
]


@pytest.mark.parametrize("bad", BAD)
def test_a_malformed_further_legend_is_refused(bad: dict[str, Any]) -> None:
    with pytest.raises(ValueError):
        validate_more_legends(bad["more"])


def test_the_route_refuses_a_further_legend_with_no_rows() -> None:
    body = {
        **CASES[0]["request"],
        "text_fonts": {"legend": {"more": [{"at": [0.1, 0.1], "rows": []}]}},
    }
    assert client.post("/api/export/figure", json=body).status_code == 422
