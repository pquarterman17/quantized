"""A 2-D map's look (palette extras, colour bar) -- screen == export, the BACKEND half.

``frontend/src/components/Stage/mapLookFixture.test.ts`` pins, per case, the exact
``/api/export/map-figure`` body MapStage sends beside what the canvas paints for the first row of
the grid (RGBA; alpha 0 = no colour) and the colour bar it draws. The rendered figure must agree.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import matplotlib.figure
import numpy as np
import pytest
from fastapi.testclient import TestClient

from quantized.app import app
from quantized.calc.figure_map import render_map_figure

client = TestClient(app)
CASES = json.loads(
    (Path(__file__).parent / "fixtures" / "wire" / "map_look.json").read_text(encoding="utf-8")
)["cases"]


def _figure(monkeypatch: pytest.MonkeyPatch, body: dict[str, Any]) -> Any:
    kept: list[Any] = []
    real = matplotlib.figure.Figure.savefig

    def capturing(self: Any, *a: Any, **kw: Any) -> None:
        kept.append(self)
        real(self, *a, **kw)

    monkeypatch.setattr(matplotlib.figure.Figure, "savefig", capturing)
    r = client.post("/api/export/map-figure", json=body)
    monkeypatch.undo()
    assert r.status_code == 200, r.text
    return kept[-1]


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_the_heatmap_has_the_colours_the_canvas_paints(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    if not case["exact"]:
        pytest.skip("the ramp is a matplotlib name (the canvas samples a short table of it)")
    fig = _figure(monkeypatch, case["request"])
    mesh = fig.axes[0].collections[0]
    rgba = np.rint(np.asarray(mesh.to_rgba(mesh.get_array())) * 255)
    first = rgba.reshape(2, -1, 4)[0]  # the first data row
    for got, want in zip(first, case["rgba"], strict=True):
        if want[3] == 0:
            assert got[3] == 0
        else:
            assert np.abs(got[:3] - np.array(want[:3])).max() <= 2, (got, want)


@pytest.mark.parametrize(
    "case", [c for c in CASES if c["bar"] is not None], ids=lambda c: c["name"]
)
def test_the_colour_bar_is_where_and_as_the_canvas_draws_it(
    monkeypatch: pytest.MonkeyPatch, case: dict[str, Any]
) -> None:
    fig = _figure(monkeypatch, case["request"])
    bar = case["bar"]
    if not bar["show"]:
        assert len(fig.axes) == 1, "a hidden colour bar must not be drawn in the export"
        return
    ax, cax = fig.axes[0], fig.axes[1]
    fig.canvas.draw()
    a, c = ax.get_position(), cax.get_position()
    side = bar["side"]
    assert {
        "right": c.x0 >= a.x1,
        "left": c.x1 <= a.x0,
        "top": c.y0 >= a.y1,
        "bottom": c.y1 <= a.y0,
    }[side]
    horizontal = side in ("top", "bottom")
    assert (cax.get_xlabel() if horizontal else cax.get_ylabel()) == bar["title"]
    if "labels" in bar:
        labels = cax.get_xticklabels() if horizontal else cax.get_yticklabels()
        texts = [t.get_text() for t in labels]
        assert [t.replace("−", "-") for t in texts] == bar["labels"]


def test_no_look_renders_as_before() -> None:
    kw: dict[str, Any] = {"kind": "heatmap", "fmt": "png", "dpi": 60, "style": "default"}
    z = [[1.0, 2.0], [3.0, 4.0]]
    plain = render_map_figure([0, 1], [0, 1], z, **kw)
    assert render_map_figure([0, 1], [0, 1], z, look=None, **kw) == plain
    assert render_map_figure([0, 1], [0, 1], z, look={}, **kw) == plain


def test_a_look_bar_is_refused_when_malformed() -> None:
    body = {**CASES[0]["request"], "look": {"bar": {"side": "diagonal"}}}
    assert client.post("/api/export/map-figure", json=body).status_code == 422
    body = {**CASES[0]["request"], "look": {"under": "red"}}
    assert client.post("/api/export/map-figure", json=body).status_code == 422
