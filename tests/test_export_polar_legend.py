"""The polar plot's legend: screen == export, the BACKEND half.

``frontend/src/lib/polarLegendFixture.test.tsx`` pins, per case, what the polar stage's legend draws
(whether a box stands, its rows in order, its title, its place) beside the request the Stage's
export commands send. Here matplotlib must draw the same legend: the same rows in the same order,
the same title, in the place the screen names. A request without ``polar.legend`` keeps the
legend the polar figure always had (one outside right with two curves or more).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import pytest
from fastapi.testclient import TestClient
from matplotlib.projections.polar import PolarAxes

from quantized.app import app

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "polar_legend.json").read_text(encoding="utf-8")
)["cases"]
UPPER_LEFT, LOWER_LEFT = 2, 3


def _axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> PolarAxes:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    (ax,) = [a for a in kept[-1].axes if isinstance(a, PolarAxes)]
    return ax


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_legend_is_the_one_the_screen_draws(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    ax = _axes(monkeypatch, case["request"])
    legend = ax.get_legend()
    screen = case["screen"]
    if screen is None:
        assert legend is None
        return
    assert legend is not None
    assert [t.get_text() for t in legend.get_texts()] == screen["rows"]
    title = legend.get_title().get_text()
    assert (title or None) == screen["title"]
    if screen["columns"]:
        assert legend._ncols == len(screen["columns"])
    place = screen["place"]
    if place in ("out", "auto"):  # outside, right of the circle, from its top
        assert legend._loc == UPPER_LEFT
        anchor = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        assert (anchor.x0, anchor.y0) == pytest.approx((1.05, 1.0))
    elif place == "sw":
        assert legend._loc == LOWER_LEFT
    elif place == "free":  # a fraction of the frame, from its top left
        fx, fy = case["request"]["polar"]["legend"]["anchor"]
        anchor = legend.get_bbox_to_anchor().transformed(ax.transAxes.inverted())
        assert (anchor.x0, anchor.y0) == pytest.approx((fx, 1.0 - fy))


def test_bold_font_and_columns_reach_the_legend(monkeypatch: pytest.MonkeyPatch) -> None:
    case = next(c for c in CASES if c["name"].startswith("two columns"))
    legend = _axes(monkeypatch, case["request"]).get_legend()
    assert legend is not None
    assert legend._ncols == 2
    assert all(t.get_fontweight() == "bold" for t in legend.get_texts())


def test_a_request_with_no_legend_block_keeps_the_old_legend(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = json.loads(json.dumps(CASES[0]["request"]))
    del body["polar"]["legend"]
    legend = _axes(monkeypatch, body).get_legend()
    assert legend is not None and len(legend.get_texts()) == 3
    one = json.loads(json.dumps(body))
    one["y_keys"] = [1]
    one["series_styles"] = [one["series_styles"][1]]
    assert _axes(monkeypatch, one).get_legend() is None  # one curve: no legend, as before


def _undated(data: bytes) -> bytes:
    import re

    return re.sub(rb"/(CreationDate|ModDate) \(D:[^)]*\)", b"", data)


def test_an_untouched_plot_exports_the_bytes_it_exported_before_the_legend_block() -> None:
    """Two curves or more, the legend auto: the same call, so the same bytes (PDF and PNG)."""
    new = json.loads(json.dumps(CASES[0]["request"]))
    old = json.loads(json.dumps(new))
    del old["polar"]["legend"]
    for fmt in ("png", "pdf"):
        a = client.post("/api/export/figure", json={**new, "fmt": fmt})
        b = client.post("/api/export/figure", json={**old, "fmt": fmt})
        assert a.status_code == b.status_code == 200
        assert _undated(a.content) == _undated(b.content)
