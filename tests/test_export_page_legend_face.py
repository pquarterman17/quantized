"""A panel legend of "Export page" sits on a background, so a row over a curve of its colour reads.

The request is the pinned ``panel_views_page.json`` one: its panels' legends carry
``text_fonts.legend`` = the plot's own background at the screen legend's opacity and no border.
The page's own legend look, where it sets a background, replaces it.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any

import matplotlib.colors
import matplotlib.figure
import pytest
from fastapi.testclient import TestClient

from quantized.app import app

client = TestClient(app)
CASE = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "panel_views_page.json").read_text(
        encoding="utf-8"
    )
)["cases"][0]


def _legends(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> list[Any]:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/figure-page", json={**body, "fmt": "svg"})
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return [ax.get_legend() for ax in kept[-1].axes if ax.lines and ax.get_legend() is not None]


def test_a_panel_legend_has_the_plots_background_at_the_screens_opacity_and_no_border(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    legends = _legends(monkeypatch, CASE["request"])
    assert len(legends) == 2  # the third panel hides its legend
    for lg in legends:
        assert lg.get_frame_on()
        frame = lg.get_frame()
        face = matplotlib.colors.to_rgba(lg.axes.get_facecolor())
        assert tuple(frame.get_facecolor()[:3]) == pytest.approx(face[:3])
        # see-through, or the reading face where a curve passes through the box (F-1199)
        assert frame.get_facecolor()[3] in (pytest.approx(0.2), pytest.approx(0.82))
        assert frame.get_linewidth() == 0.0
        assert tuple(frame.get_edgecolor()) == (0.0, 0.0, 0.0, 0.0)


def test_the_pages_own_legend_background_replaces_it(monkeypatch: pytest.MonkeyPatch) -> None:
    body = copy.deepcopy(CASE["request"])
    for p in body["panels"]:
        if "text_fonts" in p["figure"]:
            p["figure"]["text_fonts"]["legend"].update({"bg": "#ffffcc", "bg_alpha": 0.5})
            p["figure"]["text_fonts"]["legend"].pop(
                "bg_auto", None
            )  # a stated face is not the app's
    for lg in _legends(monkeypatch, body):
        assert lg._qz_own_face and not lg._qz_app_face
        assert tuple(lg.get_frame().get_facecolor()) == pytest.approx((1.0, 1.0, 0.8, 0.5))


def test_the_pinned_default_face_is_marked_the_apps_and_is_honoured(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    sent = [
        p["figure"]["text_fonts"]["legend"]
        for p in CASE["request"]["panels"]
        if "text_fonts" in p["figure"]
    ]
    assert sent and all(lg["bg_auto"] is True for lg in sent)
    for lg in _legends(monkeypatch, CASE["request"]):
        assert lg._qz_app_face  # the export may fit it over a curve
