"""Arrange panels on "Export page" -- screen == export, the BACKEND half.

``frontend/src/lib/panelPlacePageFixture.test.ts`` drives the real "Export page" command with a
page whose panels were placed by hand (a flush stack that loses a panel, a resize, a moved parent
whose inset follows) and pins the request in ``panel_place_page.json`` with what the page must
hold. The rendered page must put every frame (the plot area) exactly at its ``page_rect``, draw an
X axis on every panel of a stack that no longer touches, and paint an inset above the rest.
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

FIXTURE = Path(__file__).parent / "fixtures" / "wire" / "panel_place_page.json"
CASE = json.loads(FIXTURE.read_text(encoding="utf-8"))["cases"][0]


def _drawn_axes(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[Any]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure-page", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return [ax for ax in kept[-1].axes if ax.lines]


def _by_label(axes: list[Any]) -> dict[str, Any]:
    """The axes by the curve's legend text, which is the panel's figure id."""
    return {ax.lines[0].get_label(): ax for ax in axes}


def test_every_frame_is_where_the_screen_places_it(monkeypatch: pytest.MonkeyPatch) -> None:
    axes = _by_label(_drawn_axes(monkeypatch, CASE["request"]))
    assert len(axes) == 4
    for fig, want in zip(("G/a", "G/b", "G/c", "G/i"), CASE["want"], strict=True):
        x, y, w, h = want["page_rect"]
        pos = axes[fig].get_position()
        # page_rect is top-left origin, matplotlib's axes rect is bottom-left
        assert [pos.x0, pos.y0, pos.width, pos.height] == pytest.approx(
            [x, 1 - y - h, w, h], abs=1e-6
        )


def test_the_inset_is_painted_above_the_others(monkeypatch: pytest.MonkeyPatch) -> None:
    axes = _by_label(_drawn_axes(monkeypatch, CASE["request"]))
    for fig, want in zip(("G/a", "G/b", "G/c", "G/i"), CASE["want"], strict=True):
        assert (axes[fig].get_zorder() >= 2) == want["inset"]


def test_a_stack_that_lost_a_panel_draws_an_x_axis_on_each(monkeypatch: pytest.MonkeyPatch) -> None:
    axes = _by_label(_drawn_axes(monkeypatch, CASE["request"]))
    for fig, want in zip(("G/a", "G/b", "G/c", "G/i"), CASE["want"], strict=True):
        assert want["hide_x"] is False
        if fig in ("G/a", "G/b", "G/c"):
            assert axes[fig].xaxis.get_ticklabels(), fig
            assert axes[fig].xaxis.get_tick_params()["labelbottom"] is True, fig


def test_the_untouched_stack_still_hides_the_upper_panels_x_numbers(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    body = json.loads(json.dumps(CASE["request"]))
    # the import's own frames: a over b, flush, one X axis under the pair
    body["panels"][0]["page_rect"] = [0.1, 0.1, 0.4, 0.3]
    body["panels"][1]["page_rect"] = [0.1, 0.4, 0.4, 0.3]
    body["panels"][0]["hide_x"] = True
    axes = _by_label(_drawn_axes(monkeypatch, body))
    assert axes["G/a"].xaxis.get_tick_params()["labelbottom"] is False
    assert axes["G/b"].xaxis.get_tick_params()["labelbottom"] is True
